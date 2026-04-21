#include <napi.h>

#include <libewf.h>

#include <algorithm>
#include <cstdint>
#include <limits>
#include <memory>
#include <string>
#include <utility>
#include <vector>

namespace {

[[noreturn]] void ThrowNamed(const Napi::Env& env, const char* name, const std::string& message) {
  if (std::string(name) == "TypeError") {
    auto error = Napi::TypeError::New(env, message);
    error.Value().Set("name", Napi::String::New(env, name));
    throw error;
  }

  auto error = Napi::Error::New(env, message);
  error.Value().Set("name", Napi::String::New(env, name));
  throw error;
}

std::string ConsumeLibewfError(libewf_error_t** error, const std::string& fallback) {
  if (error == nullptr || *error == nullptr) {
    return fallback;
  }

  std::vector<char> buffer(8192);
  const int result = libewf_error_sprint(*error, buffer.data(), buffer.size());
  libewf_error_free(error);

  if (result == 1 && buffer[0] != '\0') {
    return std::string(buffer.data());
  }
  return fallback;
}

int64_t GetInt64(const Napi::Value& value, const char* label) {
  if (value.IsBigInt()) {
    bool lossless = false;
    const int64_t parsed = value.As<Napi::BigInt>().Int64Value(&lossless);
    if (!lossless) {
      ThrowNamed(value.Env(), "ValueError", std::string(label) + " must fit inside a signed 64-bit integer.");
    }
    return parsed;
  }

  if (value.IsNumber()) {
    return value.As<Napi::Number>().Int64Value();
  }

  ThrowNamed(value.Env(), "TypeError", std::string(label) + " must be a number or bigint.");
}

uint64_t GetUint64(const Napi::Value& value, const char* label) {
  if (value.IsBigInt()) {
    bool lossless = false;
    const uint64_t parsed = value.As<Napi::BigInt>().Uint64Value(&lossless);
    if (!lossless) {
      ThrowNamed(value.Env(), "ValueError", std::string(label) + " must fit inside an unsigned 64-bit integer.");
    }
    return parsed;
  }

  if (value.IsNumber()) {
    const int64_t parsed = value.As<Napi::Number>().Int64Value();
    if (parsed < 0) {
      ThrowNamed(value.Env(), "ValueError", std::string(label) + " cannot be negative.");
    }
    return static_cast<uint64_t>(parsed);
  }

  ThrowNamed(value.Env(), "TypeError", std::string(label) + " must be a number or bigint.");
}

size_t GetSizeArgument(const Napi::Value& value, const char* label) {
  const uint64_t parsed = GetUint64(value, label);
  if (parsed > static_cast<uint64_t>(std::numeric_limits<size_t>::max())) {
    ThrowNamed(value.Env(), "ValueError", std::string(label) + " exceeds the maximum supported size.");
  }
  return static_cast<size_t>(parsed);
}

Napi::BigInt ToBigInt(const Napi::Env& env, const int64_t value) {
  return Napi::BigInt::New(env, value);
}

Napi::BigInt ToBigInt(const Napi::Env& env, const uint64_t value) {
  return Napi::BigInt::New(env, value);
}

template <typename SizeFn, typename GetFn>
Napi::Value ReadOptionalUtf8String(const Napi::Env& env, const std::string& description, SizeFn&& sizeFn, GetFn&& getFn) {
  libewf_error_t* error = nullptr;
  size_t valueSize = 0;

  int result = sizeFn(&valueSize, &error);
  if (result == -1) {
    ThrowNamed(env, "IOError", ConsumeLibewfError(&error, "unable to retrieve " + description + " size."));
  }
  if (result == 0 || valueSize == 0) {
    return env.Null();
  }

  std::vector<uint8_t> buffer(valueSize);
  result = getFn(buffer.data(), valueSize, &error);
  if (result == -1) {
    ThrowNamed(env, "IOError", ConsumeLibewfError(&error, "unable to retrieve " + description + "."));
  }
  if (result == 0) {
    return env.Null();
  }

  return Napi::String::New(env, reinterpret_cast<const char*>(buffer.data()), valueSize - 1);
}

Napi::Value PosixTimestampToDate(const Napi::Env& env, const int64_t timestamp) {
  return Napi::Date::New(env, static_cast<double>(timestamp) * 1000.0);
}

std::vector<std::string> GetFilenames(const Napi::Value& value) {
  if (!value.IsArray()) {
    ThrowNamed(value.Env(), "TypeError", "filenames must be an array of strings.");
  }

  const auto array = value.As<Napi::Array>();
  const uint32_t length = array.Length();

  if (length == 0) {
    ThrowNamed(value.Env(), "ValueError", "invalid number of files.");
  }

  std::vector<std::string> filenames;
  filenames.reserve(length);

  for (uint32_t index = 0; index < length; index += 1) {
    const Napi::Value item = array.Get(index);
    if (!item.IsString()) {
      ThrowNamed(item.Env(), "TypeError", "filenames must contain only strings.");
    }
    filenames.push_back(item.As<Napi::String>().Utf8Value());
  }

  return filenames;
}

int GetAccessFlags(const Napi::Env& env, const std::string& mode) {
  if (mode == "r" || mode == "rb") {
    return libewf_get_access_flags_read();
  }
  if (mode == "w" || mode == "wb") {
    return libewf_get_access_flags_write();
  }
  if (mode == "a" || mode == "ab") {
    return libewf_get_access_flags_write_resume();
  }
  ThrowNamed(env, "ValueError", "unsupported mode: " + mode + ".");
}

class NativeFileEntry;

class NativeHandle final : public Napi::ObjectWrap<NativeHandle> {
 public:
  static Napi::Object Init(Napi::Env env, Napi::Object exports);
  static Napi::FunctionReference constructor;

  explicit NativeHandle(const Napi::CallbackInfo& info) : Napi::ObjectWrap<NativeHandle>(info) {
    libewf_error_t* error = nullptr;
    const int result = libewf_handle_initialize(&handle_, &error);
    if (result != 1) {
      ThrowNamed(info.Env(), "MemoryError", ConsumeLibewfError(&error, "unable to initialize handle."));
    }
  }

  ~NativeHandle() override {
    Cleanup();
  }

  Napi::Value Close(const Napi::CallbackInfo& info) {
    if (handle_ != nullptr && is_open_) {
      libewf_error_t* error = nullptr;
      const int result = libewf_handle_close(handle_, &error);
      if (result != 0 && result != 1) {
        ThrowNamed(info.Env(), "IOError", ConsumeLibewfError(&error, "unable to close handle."));
      }
      is_open_ = false;
    }
    return info.Env().Undefined();
  }

  Napi::Value GetHandleValue() {
    return Value();
  }

 private:
  libewf_handle_t* handle_ = nullptr;
  bool is_open_ = false;

  void Cleanup() {
    if (handle_ != nullptr && is_open_) {
      libewf_handle_close(handle_, nullptr);
      is_open_ = false;
    }
    if (handle_ != nullptr) {
      libewf_handle_free(&handle_, nullptr);
      handle_ = nullptr;
    }
  }

  void EnsureOpen(const Napi::Env& env) const {
    if (handle_ == nullptr || !is_open_) {
      ThrowNamed(env, "IOError", "unable to operate on a closed handle.");
    }
  }

  uint64_t RemainingMediaSize(const Napi::Env& env) {
    EnsureOpen(env);

    libewf_error_t* error = nullptr;
    size64_t mediaSize = 0;
    off64_t offset = 0;

    if (libewf_handle_get_media_size(handle_, &mediaSize, &error) != 1) {
      ThrowNamed(env, "IOError", ConsumeLibewfError(&error, "unable to retrieve media size."));
    }
    if (libewf_handle_get_offset(handle_, &offset, &error) != 1) {
      ThrowNamed(env, "IOError", ConsumeLibewfError(&error, "unable to retrieve current offset."));
    }

    if (offset < 0) {
      return mediaSize;
    }

    const uint64_t unsignedOffset = static_cast<uint64_t>(offset);
    if (unsignedOffset >= mediaSize) {
      return 0;
    }
    return mediaSize - unsignedOffset;
  }

  Napi::Value Open(const Napi::CallbackInfo& info) {
    const auto env = info.Env();
    if (info.Length() < 1) {
      ThrowNamed(env, "TypeError", "open(filenames, mode='r') requires filenames.");
    }

    const auto filenames = GetFilenames(info[0]);
    const std::string mode = info.Length() > 1 && !info[1].IsUndefined() ? info[1].As<Napi::String>().Utf8Value() : "r";
    const int accessFlags = GetAccessFlags(env, mode);

    std::vector<char*> argv;
    argv.reserve(filenames.size());
    for (const auto& filename : filenames) {
      argv.push_back(const_cast<char*>(filename.c_str()));
    }

    libewf_error_t* error = nullptr;
    const int result = libewf_handle_open(handle_, argv.data(), static_cast<int>(argv.size()), accessFlags, &error);
    if (result != 1) {
      ThrowNamed(env, "IOError", ConsumeLibewfError(&error, "unable to open handle."));
    }

    is_open_ = true;
    return env.Undefined();
  }

  Napi::Value SignalAbort(const Napi::CallbackInfo& info) {
    libewf_error_t* error = nullptr;
    if (libewf_handle_signal_abort(handle_, &error) != 1) {
      ThrowNamed(info.Env(), "IOError", ConsumeLibewfError(&error, "unable to signal abort."));
    }
    return info.Env().Undefined();
  }

  Napi::Value ReadBuffer(const Napi::CallbackInfo& info) {
    const auto env = info.Env();
    EnsureOpen(env);

    size_t size = 0;
    if (info.Length() >= 1 && !info[0].IsUndefined()) {
      size = GetSizeArgument(info[0], "size");
    } else {
      const uint64_t remaining = RemainingMediaSize(env);
      if (remaining > static_cast<uint64_t>(std::numeric_limits<size_t>::max())) {
        ThrowNamed(env, "ValueError", "remaining media size exceeds the maximum supported buffer length.");
      }
      size = static_cast<size_t>(remaining);
    }

    std::vector<uint8_t> buffer(size);
    libewf_error_t* error = nullptr;
    const ssize_t result = libewf_handle_read_buffer(handle_, buffer.data(), size, &error);
    if (result < 0) {
      ThrowNamed(env, "IOError", ConsumeLibewfError(&error, "unable to read buffer."));
    }

    return Napi::Buffer<uint8_t>::Copy(env, buffer.data(), static_cast<size_t>(result));
  }

  Napi::Value ReadBufferAtOffset(const Napi::CallbackInfo& info) {
    const auto env = info.Env();
    EnsureOpen(env);

    if (info.Length() < 2) {
      ThrowNamed(env, "TypeError", "read_buffer_at_offset(size, offset) requires size and offset.");
    }

    const size_t size = GetSizeArgument(info[0], "size");
    const int64_t offset = GetInt64(info[1], "offset");
    if (offset < 0) {
      ThrowNamed(env, "ValueError", "offset cannot be negative.");
    }

    std::vector<uint8_t> buffer(size);
    libewf_error_t* error = nullptr;
    const ssize_t result = libewf_handle_read_buffer_at_offset(handle_, buffer.data(), size, offset, &error);
    if (result < 0) {
      ThrowNamed(env, "IOError", ConsumeLibewfError(&error, "unable to read buffer at offset."));
    }

    return Napi::Buffer<uint8_t>::Copy(env, buffer.data(), static_cast<size_t>(result));
  }

  Napi::Value WriteBuffer(const Napi::CallbackInfo& info) {
    const auto env = info.Env();
    EnsureOpen(env);

    if (info.Length() < 1 || !info[0].IsBuffer()) {
      ThrowNamed(env, "TypeError", "write_buffer(buffer) requires a Buffer.");
    }

    const auto buffer = info[0].As<Napi::Buffer<uint8_t>>();
    libewf_error_t* error = nullptr;
    const ssize_t result = libewf_handle_write_buffer(handle_, buffer.Data(), buffer.Length(), &error);
    if (result < 0) {
      ThrowNamed(env, "IOError", ConsumeLibewfError(&error, "unable to write buffer."));
    }

    return env.Undefined();
  }

  Napi::Value WriteBufferAtOffset(const Napi::CallbackInfo& info) {
    const auto env = info.Env();
    EnsureOpen(env);

    if (info.Length() < 2 || !info[0].IsBuffer()) {
      ThrowNamed(env, "TypeError", "write_buffer_at_offset(buffer, offset) requires a Buffer and offset.");
    }

    const auto buffer = info[0].As<Napi::Buffer<uint8_t>>();
    const int64_t offset = GetInt64(info[1], "offset");
    libewf_error_t* error = nullptr;
    const ssize_t result = libewf_handle_write_buffer_at_offset(handle_, buffer.Data(), buffer.Length(), offset, &error);
    if (result < 0) {
      ThrowNamed(env, "IOError", ConsumeLibewfError(&error, "unable to write buffer at offset."));
    }

    return env.Undefined();
  }

  Napi::Value SeekOffset(const Napi::CallbackInfo& info) {
    const auto env = info.Env();
    EnsureOpen(env);

    if (info.Length() < 2) {
      ThrowNamed(env, "TypeError", "seek_offset(offset, whence) requires offset and whence.");
    }

    const int64_t offset = GetInt64(info[0], "offset");
    if (!info[1].IsNumber()) {
      ThrowNamed(env, "TypeError", "whence must be a number.");
    }
    const int whence = info[1].As<Napi::Number>().Int32Value();

    libewf_error_t* error = nullptr;
    const off64_t result = libewf_handle_seek_offset(handle_, offset, whence, &error);
    if (result < 0) {
      ThrowNamed(env, "IOError", ConsumeLibewfError(&error, "unable to seek offset."));
    }

    return env.Undefined();
  }

  Napi::Value GetOffset(const Napi::CallbackInfo& info) {
    const auto env = info.Env();
    EnsureOpen(env);

    libewf_error_t* error = nullptr;
    off64_t offset = 0;
    if (libewf_handle_get_offset(handle_, &offset, &error) != 1) {
      ThrowNamed(env, "IOError", ConsumeLibewfError(&error, "unable to retrieve current offset."));
    }

    return ToBigInt(env, static_cast<int64_t>(offset));
  }

  Napi::Value GetMediaSize(const Napi::CallbackInfo& info) {
    return GetSize64Property(info.Env(), "media size", [this](size64_t* value, libewf_error_t** error) {
      return libewf_handle_get_media_size(handle_, value, error);
    });
  }

  Napi::Value GetSectorsPerChunk(const Napi::CallbackInfo& info) {
    return GetUint32Property(info.Env(), "sectors per chunk", [this](uint32_t* value, libewf_error_t** error) {
      return libewf_handle_get_sectors_per_chunk(handle_, value, error);
    });
  }

  Napi::Value GetBytesPerSector(const Napi::CallbackInfo& info) {
    return GetUint32Property(info.Env(), "bytes per sector", [this](uint32_t* value, libewf_error_t** error) {
      return libewf_handle_get_bytes_per_sector(handle_, value, error);
    });
  }

  Napi::Value GetNumberOfSectors(const Napi::CallbackInfo& info) {
    const auto env = info.Env();
    EnsureOpen(env);

    libewf_error_t* error = nullptr;
    uint64_t value = 0;
    if (libewf_handle_get_number_of_sectors(handle_, &value, &error) != 1) {
      ThrowNamed(env, "IOError", ConsumeLibewfError(&error, "unable to retrieve number of sectors."));
    }
    return ToBigInt(env, value);
  }

  Napi::Value GetChunkSize(const Napi::CallbackInfo& info) {
    return GetSize32Property(info.Env(), "chunk size", [this](size32_t* value, libewf_error_t** error) {
      return libewf_handle_get_chunk_size(handle_, value, error);
    });
  }

  Napi::Value GetErrorGranularity(const Napi::CallbackInfo& info) {
    return GetUint32Property(info.Env(), "error granularity", [this](uint32_t* value, libewf_error_t** error) {
      return libewf_handle_get_error_granularity(handle_, value, error);
    });
  }

  Napi::Value GetCompressionMethod(const Napi::CallbackInfo& info) {
    return GetUint16Property(info.Env(), "compression method", [this](uint16_t* value, libewf_error_t** error) {
      return libewf_handle_get_compression_method(handle_, value, error);
    });
  }

  Napi::Value GetMediaType(const Napi::CallbackInfo& info) {
    return GetUint8Property(info.Env(), "media type", [this](uint8_t* value, libewf_error_t** error) {
      return libewf_handle_get_media_type(handle_, value, error);
    });
  }

  Napi::Value GetMediaFlags(const Napi::CallbackInfo& info) {
    return GetUint8Property(info.Env(), "media flags", [this](uint8_t* value, libewf_error_t** error) {
      return libewf_handle_get_media_flags(handle_, value, error);
    });
  }

  Napi::Value GetFormat(const Napi::CallbackInfo& info) {
    return GetUint8Property(info.Env(), "format", [this](uint8_t* value, libewf_error_t** error) {
      return libewf_handle_get_format(handle_, value, error);
    });
  }

  Napi::Value GetHeaderCodepage(const Napi::CallbackInfo& info) {
    const auto env = info.Env();
    EnsureOpen(env);

    libewf_error_t* error = nullptr;
    int codepage = 0;
    if (libewf_handle_get_header_codepage(handle_, &codepage, &error) != 1) {
      ThrowNamed(env, "IOError", ConsumeLibewfError(&error, "unable to retrieve header codepage."));
    }
    return Napi::Number::New(env, codepage);
  }

  Napi::Value SetHeaderCodepage(const Napi::CallbackInfo& info) {
    const auto env = info.Env();
    EnsureOpen(env);

    if (info.Length() < 1 || !info[0].IsNumber()) {
      ThrowNamed(env, "TypeError", "set_header_codepage(codepage) requires a numeric codepage.");
    }

    const int codepage = info[0].As<Napi::Number>().Int32Value();
    libewf_error_t* error = nullptr;
    if (libewf_handle_set_header_codepage(handle_, codepage, &error) != 1) {
      ThrowNamed(env, "IOError", ConsumeLibewfError(&error, "unable to set header codepage."));
    }
    return env.Undefined();
  }

  Napi::Value GetHeaderValue(const Napi::CallbackInfo& info) {
    const auto env = info.Env();
    EnsureOpen(env);

    if (info.Length() < 1 || !info[0].IsString()) {
      ThrowNamed(env, "TypeError", "get_header_value(identifier) requires a string identifier.");
    }

    const std::string identifier = info[0].As<Napi::String>().Utf8Value();
    return ReadOptionalUtf8String(
      env,
      "header value",
      [this, &identifier](size_t* size, libewf_error_t** error) {
        return libewf_handle_get_utf8_header_value_size(
          handle_,
          reinterpret_cast<const uint8_t*>(identifier.c_str()),
          identifier.size(),
          size,
          error
        );
      },
      [this, &identifier](uint8_t* buffer, size_t size, libewf_error_t** error) {
        return libewf_handle_get_utf8_header_value(
          handle_,
          reinterpret_cast<const uint8_t*>(identifier.c_str()),
          identifier.size(),
          buffer,
          size,
          error
        );
      }
    );
  }

  Napi::Value GetHeaderValues(const Napi::CallbackInfo& info) {
    const auto env = info.Env();
    EnsureOpen(env);

    libewf_error_t* error = nullptr;
    uint32_t numberOfValues = 0;
    if (libewf_handle_get_number_of_header_values(handle_, &numberOfValues, &error) != 1) {
      ThrowNamed(env, "IOError", ConsumeLibewfError(&error, "unable to retrieve number of header values."));
    }

    Napi::Object values = Napi::Object::New(env);

    for (uint32_t index = 0; index < numberOfValues; index += 1) {
      size_t identifierSize = 0;
      if (libewf_handle_get_header_value_identifier_size(handle_, index, &identifierSize, &error) != 1) {
        ThrowNamed(env, "IOError", ConsumeLibewfError(&error, "unable to retrieve header value identifier size."));
      }

      std::vector<uint8_t> identifierBuffer(identifierSize);
      if (libewf_handle_get_header_value_identifier(handle_, index, identifierBuffer.data(), identifierSize, &error) != 1) {
        ThrowNamed(env, "IOError", ConsumeLibewfError(&error, "unable to retrieve header value identifier."));
      }

      std::string identifier(reinterpret_cast<const char*>(identifierBuffer.data()), identifierSize - 1);
      const Napi::Value maybeValue = ReadOptionalUtf8String(
        env,
        "header value",
        [this, &identifier](size_t* size, libewf_error_t** innerError) {
          return libewf_handle_get_utf8_header_value_size(
            handle_,
            reinterpret_cast<const uint8_t*>(identifier.c_str()),
            identifier.size(),
            size,
            innerError
          );
        },
        [this, &identifier](uint8_t* buffer, size_t size, libewf_error_t** innerError) {
          return libewf_handle_get_utf8_header_value(
            handle_,
            reinterpret_cast<const uint8_t*>(identifier.c_str()),
            identifier.size(),
            buffer,
            size,
            innerError
          );
        }
      );

      if (!maybeValue.IsNull()) {
        values.Set(identifier, maybeValue);
      }
    }

    return values;
  }

  Napi::Value GetHashValue(const Napi::CallbackInfo& info) {
    const auto env = info.Env();
    EnsureOpen(env);

    if (info.Length() < 1 || !info[0].IsString()) {
      ThrowNamed(env, "TypeError", "get_hash_value(identifier) requires a string identifier.");
    }

    const std::string identifier = info[0].As<Napi::String>().Utf8Value();
    return ReadOptionalUtf8String(
      env,
      "hash value",
      [this, &identifier](size_t* size, libewf_error_t** error) {
        return libewf_handle_get_utf8_hash_value_size(
          handle_,
          reinterpret_cast<const uint8_t*>(identifier.c_str()),
          identifier.size(),
          size,
          error
        );
      },
      [this, &identifier](uint8_t* buffer, size_t size, libewf_error_t** error) {
        return libewf_handle_get_utf8_hash_value(
          handle_,
          reinterpret_cast<const uint8_t*>(identifier.c_str()),
          identifier.size(),
          buffer,
          size,
          error
        );
      }
    );
  }

  Napi::Value GetHashValues(const Napi::CallbackInfo& info) {
    const auto env = info.Env();
    EnsureOpen(env);

    libewf_error_t* error = nullptr;
    uint32_t numberOfValues = 0;
    if (libewf_handle_get_number_of_hash_values(handle_, &numberOfValues, &error) != 1) {
      ThrowNamed(env, "IOError", ConsumeLibewfError(&error, "unable to retrieve number of hash values."));
    }

    Napi::Object values = Napi::Object::New(env);

    for (uint32_t index = 0; index < numberOfValues; index += 1) {
      size_t identifierSize = 0;
      if (libewf_handle_get_hash_value_identifier_size(handle_, index, &identifierSize, &error) != 1) {
        ThrowNamed(env, "IOError", ConsumeLibewfError(&error, "unable to retrieve hash value identifier size."));
      }

      std::vector<uint8_t> identifierBuffer(identifierSize);
      if (libewf_handle_get_hash_value_identifier(handle_, index, identifierBuffer.data(), identifierSize, &error) != 1) {
        ThrowNamed(env, "IOError", ConsumeLibewfError(&error, "unable to retrieve hash value identifier."));
      }

      std::string identifier(reinterpret_cast<const char*>(identifierBuffer.data()), identifierSize - 1);
      const Napi::Value maybeValue = ReadOptionalUtf8String(
        env,
        "hash value",
        [this, &identifier](size_t* size, libewf_error_t** innerError) {
          return libewf_handle_get_utf8_hash_value_size(
            handle_,
            reinterpret_cast<const uint8_t*>(identifier.c_str()),
            identifier.size(),
            size,
            innerError
          );
        },
        [this, &identifier](uint8_t* buffer, size_t size, libewf_error_t** innerError) {
          return libewf_handle_get_utf8_hash_value(
            handle_,
            reinterpret_cast<const uint8_t*>(identifier.c_str()),
            identifier.size(),
            buffer,
            size,
            innerError
          );
        }
      );

      if (!maybeValue.IsNull()) {
        values.Set(identifier, maybeValue);
      }
    }

    return values;
  }

  Napi::Value GetRootFileEntry(const Napi::CallbackInfo& info);

  template <typename Getter>
  Napi::Value GetUint32Property(const Napi::Env& env, const std::string& description, Getter&& getter) {
    EnsureOpen(env);
    libewf_error_t* error = nullptr;
    uint32_t value = 0;
    if (getter(&value, &error) != 1) {
      ThrowNamed(env, "IOError", ConsumeLibewfError(&error, "unable to retrieve " + description + "."));
    }
    return Napi::Number::New(env, value);
  }

  template <typename Getter>
  Napi::Value GetUint16Property(const Napi::Env& env, const std::string& description, Getter&& getter) {
    EnsureOpen(env);
    libewf_error_t* error = nullptr;
    uint16_t value = 0;
    if (getter(&value, &error) != 1) {
      ThrowNamed(env, "IOError", ConsumeLibewfError(&error, "unable to retrieve " + description + "."));
    }
    return Napi::Number::New(env, value);
  }

  template <typename Getter>
  Napi::Value GetUint8Property(const Napi::Env& env, const std::string& description, Getter&& getter) {
    EnsureOpen(env);
    libewf_error_t* error = nullptr;
    uint8_t value = 0;
    if (getter(&value, &error) != 1) {
      ThrowNamed(env, "IOError", ConsumeLibewfError(&error, "unable to retrieve " + description + "."));
    }
    return Napi::Number::New(env, value);
  }

  template <typename Getter>
  Napi::Value GetSize32Property(const Napi::Env& env, const std::string& description, Getter&& getter) {
    EnsureOpen(env);
    libewf_error_t* error = nullptr;
    size32_t value = 0;
    if (getter(&value, &error) != 1) {
      ThrowNamed(env, "IOError", ConsumeLibewfError(&error, "unable to retrieve " + description + "."));
    }
    return Napi::Number::New(env, value);
  }

  template <typename Getter>
  Napi::Value GetSize64Property(const Napi::Env& env, const std::string& description, Getter&& getter) {
    EnsureOpen(env);
    libewf_error_t* error = nullptr;
    size64_t value = 0;
    if (getter(&value, &error) != 1) {
      ThrowNamed(env, "IOError", ConsumeLibewfError(&error, "unable to retrieve " + description + "."));
    }
    return ToBigInt(env, static_cast<uint64_t>(value));
  }

  static Napi::Value OpenWrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->Open(info);
  }
  static Napi::Value CloseWrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->Close(info);
  }
  static Napi::Value SignalAbortWrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->SignalAbort(info);
  }
  static Napi::Value ReadBufferWrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->ReadBuffer(info);
  }
  static Napi::Value ReadBufferAtOffsetWrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->ReadBufferAtOffset(info);
  }
  static Napi::Value WriteBufferWrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->WriteBuffer(info);
  }
  static Napi::Value WriteBufferAtOffsetWrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->WriteBufferAtOffset(info);
  }
  static Napi::Value SeekOffsetWrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->SeekOffset(info);
  }
  static Napi::Value GetOffsetWrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->GetOffset(info);
  }
  static Napi::Value GetMediaSizeWrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->GetMediaSize(info);
  }
  static Napi::Value GetSectorsPerChunkWrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->GetSectorsPerChunk(info);
  }
  static Napi::Value GetBytesPerSectorWrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->GetBytesPerSector(info);
  }
  static Napi::Value GetNumberOfSectorsWrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->GetNumberOfSectors(info);
  }
  static Napi::Value GetChunkSizeWrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->GetChunkSize(info);
  }
  static Napi::Value GetErrorGranularityWrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->GetErrorGranularity(info);
  }
  static Napi::Value GetCompressionMethodWrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->GetCompressionMethod(info);
  }
  static Napi::Value GetMediaTypeWrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->GetMediaType(info);
  }
  static Napi::Value GetMediaFlagsWrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->GetMediaFlags(info);
  }
  static Napi::Value GetFormatWrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->GetFormat(info);
  }
  static Napi::Value GetHeaderCodepageWrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->GetHeaderCodepage(info);
  }
  static Napi::Value SetHeaderCodepageWrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->SetHeaderCodepage(info);
  }
  static Napi::Value GetHeaderValueWrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->GetHeaderValue(info);
  }
  static Napi::Value GetHeaderValuesWrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->GetHeaderValues(info);
  }
  static Napi::Value GetHashValueWrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->GetHashValue(info);
  }
  static Napi::Value GetHashValuesWrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->GetHashValues(info);
  }
  static Napi::Value GetRootFileEntryWrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->GetRootFileEntry(info);
  }
};

class NativeFileEntry final : public Napi::ObjectWrap<NativeFileEntry> {
 public:
  static Napi::Object Init(Napi::Env env, Napi::Object exports);
  static Napi::FunctionReference constructor;

  explicit NativeFileEntry(const Napi::CallbackInfo& info) : Napi::ObjectWrap<NativeFileEntry>(info) {
    if (info.Length() < 2 || !info[0].IsExternal() || !info[1].IsObject()) {
      ThrowNamed(info.Env(), "TypeError", "NativeFileEntry is not constructible from JavaScript.");
    }

    file_entry_ = info[0].As<Napi::External<libewf_file_entry_t>>().Data();
    parent_ = Napi::Persistent(info[1].As<Napi::Object>());
  }

  ~NativeFileEntry() override {
    if (file_entry_ != nullptr) {
      libewf_file_entry_free(&file_entry_, nullptr);
      file_entry_ = nullptr;
    }
  }

  static Napi::Object NewInstance(Napi::Env env, libewf_file_entry_t* fileEntry, const Napi::Object& parent) {
    return constructor.New({
      Napi::External<libewf_file_entry_t>::New(env, fileEntry),
      parent
    });
  }

 private:
  libewf_file_entry_t* file_entry_ = nullptr;
  Napi::ObjectReference parent_;

  void EnsureEntry(const Napi::Env& env) const {
    if (file_entry_ == nullptr) {
      ThrowNamed(env, "IOError", "file entry is no longer available.");
    }
  }

  uint64_t RemainingFileEntrySize(const Napi::Env& env) {
    EnsureEntry(env);

    libewf_error_t* error = nullptr;
    size64_t size = 0;
    off64_t offset = 0;
    if (libewf_file_entry_get_size(file_entry_, &size, &error) != 1) {
      ThrowNamed(env, "IOError", ConsumeLibewfError(&error, "unable to retrieve file entry size."));
    }
    if (libewf_file_entry_get_offset(file_entry_, &offset, &error) != 1) {
      ThrowNamed(env, "IOError", ConsumeLibewfError(&error, "unable to retrieve file entry offset."));
    }

    if (offset < 0) {
      return size;
    }

    const uint64_t unsignedOffset = static_cast<uint64_t>(offset);
    if (unsignedOffset >= size) {
      return 0;
    }
    return size - unsignedOffset;
  }

  template <typename Getter>
  Napi::Value GetPosixTime(const Napi::Env& env, const std::string& description, Getter&& getter, bool asInteger) {
    EnsureEntry(env);

    libewf_error_t* error = nullptr;
    int64_t value = 0;
    const int result = getter(&value, &error);
    if (result == -1) {
      ThrowNamed(env, "IOError", ConsumeLibewfError(&error, "unable to retrieve " + description + "."));
    }
    if (result == 0) {
      return env.Null();
    }

    if (asInteger) {
      return Napi::Number::New(env, static_cast<double>(value));
    }
    return PosixTimestampToDate(env, value);
  }

  Napi::Value ReadBuffer(const Napi::CallbackInfo& info) {
    const auto env = info.Env();
    EnsureEntry(env);

    size_t size = 0;
    if (info.Length() >= 1 && !info[0].IsUndefined()) {
      size = GetSizeArgument(info[0], "size");
    } else {
      const uint64_t remaining = RemainingFileEntrySize(env);
      if (remaining > static_cast<uint64_t>(std::numeric_limits<size_t>::max())) {
        ThrowNamed(env, "ValueError", "remaining file entry size exceeds the maximum supported buffer length.");
      }
      size = static_cast<size_t>(remaining);
    }

    std::vector<uint8_t> buffer(size);
    libewf_error_t* error = nullptr;
    const ssize_t result = libewf_file_entry_read_buffer(file_entry_, buffer.data(), size, &error);
    if (result < 0) {
      ThrowNamed(env, "IOError", ConsumeLibewfError(&error, "unable to read file entry buffer."));
    }

    return Napi::Buffer<uint8_t>::Copy(env, buffer.data(), static_cast<size_t>(result));
  }

  Napi::Value ReadBufferAtOffset(const Napi::CallbackInfo& info) {
    const auto env = info.Env();
    EnsureEntry(env);

    if (info.Length() < 2) {
      ThrowNamed(env, "TypeError", "read_buffer_at_offset(size, offset) requires size and offset.");
    }

    const size_t size = GetSizeArgument(info[0], "size");
    const int64_t offset = GetInt64(info[1], "offset");
    if (offset < 0) {
      ThrowNamed(env, "ValueError", "offset cannot be negative.");
    }

    std::vector<uint8_t> buffer(size);
    libewf_error_t* error = nullptr;
    const ssize_t result = libewf_file_entry_read_buffer_at_offset(file_entry_, buffer.data(), size, offset, &error);
    if (result < 0) {
      ThrowNamed(env, "IOError", ConsumeLibewfError(&error, "unable to read file entry buffer at offset."));
    }

    return Napi::Buffer<uint8_t>::Copy(env, buffer.data(), static_cast<size_t>(result));
  }

  Napi::Value SeekOffset(const Napi::CallbackInfo& info) {
    const auto env = info.Env();
    EnsureEntry(env);

    if (info.Length() < 2 || !info[1].IsNumber()) {
      ThrowNamed(env, "TypeError", "seek_offset(offset, whence) requires offset and whence.");
    }

    const int64_t offset = GetInt64(info[0], "offset");
    const int whence = info[1].As<Napi::Number>().Int32Value();
    libewf_error_t* error = nullptr;
    const off64_t result = libewf_file_entry_seek_offset(file_entry_, offset, whence, &error);
    if (result < 0) {
      ThrowNamed(env, "IOError", ConsumeLibewfError(&error, "unable to seek file entry offset."));
    }

    return env.Undefined();
  }

  Napi::Value GetOffset(const Napi::CallbackInfo& info) {
    const auto env = info.Env();
    EnsureEntry(env);

    libewf_error_t* error = nullptr;
    off64_t offset = 0;
    if (libewf_file_entry_get_offset(file_entry_, &offset, &error) != 1) {
      ThrowNamed(env, "IOError", ConsumeLibewfError(&error, "unable to retrieve file entry offset."));
    }

    return ToBigInt(env, static_cast<int64_t>(offset));
  }

  Napi::Value GetSize(const Napi::CallbackInfo& info) {
    const auto env = info.Env();
    EnsureEntry(env);

    libewf_error_t* error = nullptr;
    size64_t size = 0;
    if (libewf_file_entry_get_size(file_entry_, &size, &error) != 1) {
      ThrowNamed(env, "IOError", ConsumeLibewfError(&error, "unable to retrieve file entry size."));
    }

    return ToBigInt(env, static_cast<uint64_t>(size));
  }

  Napi::Value GetCreationTime(const Napi::CallbackInfo& info) {
    return GetPosixTime(info.Env(), "creation time", [this](int64_t* value, libewf_error_t** error) {
      return libewf_file_entry_get_creation_time(file_entry_, value, error);
    }, false);
  }

  Napi::Value GetCreationTimeAsInteger(const Napi::CallbackInfo& info) {
    return GetPosixTime(info.Env(), "creation time", [this](int64_t* value, libewf_error_t** error) {
      return libewf_file_entry_get_creation_time(file_entry_, value, error);
    }, true);
  }

  Napi::Value GetModificationTime(const Napi::CallbackInfo& info) {
    return GetPosixTime(info.Env(), "modification time", [this](int64_t* value, libewf_error_t** error) {
      return libewf_file_entry_get_modification_time(file_entry_, value, error);
    }, false);
  }

  Napi::Value GetModificationTimeAsInteger(const Napi::CallbackInfo& info) {
    return GetPosixTime(info.Env(), "modification time", [this](int64_t* value, libewf_error_t** error) {
      return libewf_file_entry_get_modification_time(file_entry_, value, error);
    }, true);
  }

  Napi::Value GetAccessTime(const Napi::CallbackInfo& info) {
    return GetPosixTime(info.Env(), "access time", [this](int64_t* value, libewf_error_t** error) {
      return libewf_file_entry_get_access_time(file_entry_, value, error);
    }, false);
  }

  Napi::Value GetAccessTimeAsInteger(const Napi::CallbackInfo& info) {
    return GetPosixTime(info.Env(), "access time", [this](int64_t* value, libewf_error_t** error) {
      return libewf_file_entry_get_access_time(file_entry_, value, error);
    }, true);
  }

  Napi::Value GetEntryModificationTime(const Napi::CallbackInfo& info) {
    return GetPosixTime(info.Env(), "entry modification time", [this](int64_t* value, libewf_error_t** error) {
      return libewf_file_entry_get_entry_modification_time(file_entry_, value, error);
    }, false);
  }

  Napi::Value GetEntryModificationTimeAsInteger(const Napi::CallbackInfo& info) {
    return GetPosixTime(info.Env(), "entry modification time", [this](int64_t* value, libewf_error_t** error) {
      return libewf_file_entry_get_entry_modification_time(file_entry_, value, error);
    }, true);
  }

  Napi::Value GetName(const Napi::CallbackInfo& info) {
    const auto env = info.Env();
    EnsureEntry(env);

    return ReadOptionalUtf8String(
      env,
      "file entry name",
      [this](size_t* size, libewf_error_t** error) {
        return libewf_file_entry_get_utf8_name_size(file_entry_, size, error);
      },
      [this](uint8_t* buffer, size_t size, libewf_error_t** error) {
        return libewf_file_entry_get_utf8_name(file_entry_, buffer, size, error);
      }
    );
  }

  Napi::Value GetHashValueMd5(const Napi::CallbackInfo& info) {
    const auto env = info.Env();
    EnsureEntry(env);

    return ReadOptionalUtf8String(
      env,
      "MD5 hash value",
      [this](size_t* size, libewf_error_t** error) {
        *size = 33;
        return 1;
      },
      [this](uint8_t* buffer, size_t size, libewf_error_t** error) {
        return libewf_file_entry_get_utf8_hash_value_md5(file_entry_, buffer, size, error);
      }
    );
  }

  Napi::Value GetHashValueSha1(const Napi::CallbackInfo& info) {
    const auto env = info.Env();
    EnsureEntry(env);

    return ReadOptionalUtf8String(
      env,
      "SHA1 hash value",
      [this](size_t* size, libewf_error_t** error) {
        *size = 41;
        return 1;
      },
      [this](uint8_t* buffer, size_t size, libewf_error_t** error) {
        return libewf_file_entry_get_utf8_hash_value_sha1(file_entry_, buffer, size, error);
      }
    );
  }

  Napi::Value GetNumberOfSubFileEntries(const Napi::CallbackInfo& info) {
    const auto env = info.Env();
    EnsureEntry(env);

    libewf_error_t* error = nullptr;
    int count = 0;
    if (libewf_file_entry_get_number_of_sub_file_entries(file_entry_, &count, &error) != 1) {
      ThrowNamed(env, "IOError", ConsumeLibewfError(&error, "unable to retrieve number of sub file entries."));
    }

    return Napi::Number::New(env, count);
  }

  Napi::Value GetSubFileEntry(const Napi::CallbackInfo& info) {
    const auto env = info.Env();
    EnsureEntry(env);

    if (info.Length() < 1 || !info[0].IsNumber()) {
      ThrowNamed(env, "TypeError", "get_sub_file_entry(index) requires a numeric index.");
    }

    const int index = info[0].As<Napi::Number>().Int32Value();
    libewf_error_t* error = nullptr;
    libewf_file_entry_t* fileEntry = nullptr;

    if (libewf_file_entry_get_sub_file_entry(file_entry_, index, &fileEntry, &error) != 1) {
      ThrowNamed(env, "IOError", ConsumeLibewfError(&error, "unable to retrieve sub file entry."));
    }

    return NativeFileEntry::NewInstance(env, fileEntry, parent_.Value());
  }

  static Napi::Value ReadBufferWrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->ReadBuffer(info);
  }
  static Napi::Value ReadBufferAtOffsetWrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->ReadBufferAtOffset(info);
  }
  static Napi::Value SeekOffsetWrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->SeekOffset(info);
  }
  static Napi::Value GetOffsetWrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->GetOffset(info);
  }
  static Napi::Value GetSizeWrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->GetSize(info);
  }
  static Napi::Value GetCreationTimeWrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->GetCreationTime(info);
  }
  static Napi::Value GetCreationTimeAsIntegerWrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->GetCreationTimeAsInteger(info);
  }
  static Napi::Value GetModificationTimeWrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->GetModificationTime(info);
  }
  static Napi::Value GetModificationTimeAsIntegerWrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->GetModificationTimeAsInteger(info);
  }
  static Napi::Value GetAccessTimeWrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->GetAccessTime(info);
  }
  static Napi::Value GetAccessTimeAsIntegerWrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->GetAccessTimeAsInteger(info);
  }
  static Napi::Value GetEntryModificationTimeWrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->GetEntryModificationTime(info);
  }
  static Napi::Value GetEntryModificationTimeAsIntegerWrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->GetEntryModificationTimeAsInteger(info);
  }
  static Napi::Value GetNameWrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->GetName(info);
  }
  static Napi::Value GetHashValueMd5Wrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->GetHashValueMd5(info);
  }
  static Napi::Value GetHashValueSha1Wrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->GetHashValueSha1(info);
  }
  static Napi::Value GetNumberOfSubFileEntriesWrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->GetNumberOfSubFileEntries(info);
  }
  static Napi::Value GetSubFileEntryWrapped(const Napi::CallbackInfo& info) {
    return Unwrap(info.This().As<Napi::Object>())->GetSubFileEntry(info);
  }
};

Napi::FunctionReference NativeHandle::constructor;
Napi::FunctionReference NativeFileEntry::constructor;

Napi::Value NativeHandle::GetRootFileEntry(const Napi::CallbackInfo& info) {
  const auto env = info.Env();
  EnsureOpen(env);

  libewf_error_t* error = nullptr;
  libewf_file_entry_t* rootFileEntry = nullptr;
  if (libewf_handle_get_root_file_entry(handle_, &rootFileEntry, &error) != 1) {
    ThrowNamed(env, "IOError", ConsumeLibewfError(&error, "unable to retrieve root file entry."));
  }

  return NativeFileEntry::NewInstance(env, rootFileEntry, Value());
}

Napi::Object NativeHandle::Init(Napi::Env env, Napi::Object exports) {
  auto ctor = DefineClass(
    env,
    "NativeHandle",
    {
      InstanceMethod("close", &NativeHandle::Close),
      InstanceMethod("get_bytes_per_sector", &NativeHandle::GetBytesPerSector),
      InstanceMethod("get_chunk_size", &NativeHandle::GetChunkSize),
      InstanceMethod("get_compression_method", &NativeHandle::GetCompressionMethod),
      InstanceMethod("get_error_granularity", &NativeHandle::GetErrorGranularity),
      InstanceMethod("get_format", &NativeHandle::GetFormat),
      InstanceMethod("get_hash_value", &NativeHandle::GetHashValue),
      InstanceMethod("get_hash_values", &NativeHandle::GetHashValues),
      InstanceMethod("get_header_codepage", &NativeHandle::GetHeaderCodepage),
      InstanceMethod("get_header_value", &NativeHandle::GetHeaderValue),
      InstanceMethod("get_header_values", &NativeHandle::GetHeaderValues),
      InstanceMethod("get_media_flags", &NativeHandle::GetMediaFlags),
      InstanceMethod("get_media_size", &NativeHandle::GetMediaSize),
      InstanceMethod("get_media_type", &NativeHandle::GetMediaType),
      InstanceMethod("get_number_of_sectors", &NativeHandle::GetNumberOfSectors),
      InstanceMethod("get_offset", &NativeHandle::GetOffset),
      InstanceMethod("get_root_file_entry", &NativeHandle::GetRootFileEntry),
      InstanceMethod("get_sectors_per_chunk", &NativeHandle::GetSectorsPerChunk),
      InstanceMethod("open", &NativeHandle::Open),
      InstanceMethod("read_buffer", &NativeHandle::ReadBuffer),
      InstanceMethod("read_buffer_at_offset", &NativeHandle::ReadBufferAtOffset),
      InstanceMethod("seek_offset", &NativeHandle::SeekOffset),
      InstanceMethod("set_header_codepage", &NativeHandle::SetHeaderCodepage),
      InstanceMethod("signal_abort", &NativeHandle::SignalAbort),
      InstanceMethod("write_buffer", &NativeHandle::WriteBuffer),
      InstanceMethod("write_buffer_at_offset", &NativeHandle::WriteBufferAtOffset)
    }
  );

  constructor = Napi::Persistent(ctor);
  constructor.SuppressDestruct();
  exports.Set("NativeHandle", ctor);
  return exports;
}

Napi::Object NativeFileEntry::Init(Napi::Env env, Napi::Object exports) {
  auto ctor = DefineClass(
    env,
    "NativeFileEntry",
    {
      InstanceMethod("get_access_time", &NativeFileEntry::GetAccessTime),
      InstanceMethod("get_access_time_as_integer", &NativeFileEntry::GetAccessTimeAsInteger),
      InstanceMethod("get_creation_time", &NativeFileEntry::GetCreationTime),
      InstanceMethod("get_creation_time_as_integer", &NativeFileEntry::GetCreationTimeAsInteger),
      InstanceMethod("get_entry_modification_time", &NativeFileEntry::GetEntryModificationTime),
      InstanceMethod("get_entry_modification_time_as_integer", &NativeFileEntry::GetEntryModificationTimeAsInteger),
      InstanceMethod("get_hash_value_md5", &NativeFileEntry::GetHashValueMd5),
      InstanceMethod("get_hash_value_sha1", &NativeFileEntry::GetHashValueSha1),
      InstanceMethod("get_modification_time", &NativeFileEntry::GetModificationTime),
      InstanceMethod("get_modification_time_as_integer", &NativeFileEntry::GetModificationTimeAsInteger),
      InstanceMethod("get_name", &NativeFileEntry::GetName),
      InstanceMethod("get_number_of_sub_file_entries", &NativeFileEntry::GetNumberOfSubFileEntries),
      InstanceMethod("get_offset", &NativeFileEntry::GetOffset),
      InstanceMethod("get_size", &NativeFileEntry::GetSize),
      InstanceMethod("get_sub_file_entry", &NativeFileEntry::GetSubFileEntry),
      InstanceMethod("read_buffer", &NativeFileEntry::ReadBuffer),
      InstanceMethod("read_buffer_at_offset", &NativeFileEntry::ReadBufferAtOffset),
      InstanceMethod("seek_offset", &NativeFileEntry::SeekOffset)
    }
  );

  constructor = Napi::Persistent(ctor);
  constructor.SuppressDestruct();
  exports.Set("NativeFileEntry", ctor);
  return exports;
}

Napi::Value GetVersionWrapped(const Napi::CallbackInfo& info) {
  return Napi::String::New(info.Env(), libewf_get_version());
}

Napi::Value CheckFileSignatureWrapped(const Napi::CallbackInfo& info) {
  const auto env = info.Env();
  if (info.Length() < 1 || !info[0].IsString()) {
    ThrowNamed(env, "TypeError", "checkFileSignature(filename) requires a string filename.");
  }

  const std::string filename = info[0].As<Napi::String>().Utf8Value();
  libewf_error_t* error = nullptr;
  const int result = libewf_check_file_signature(filename.c_str(), &error);
  if (result == -1) {
    ThrowNamed(env, "IOError", ConsumeLibewfError(&error, "unable to check file signature."));
  }
  return Napi::Boolean::New(env, result != 0);
}

Napi::Value GlobWrapped(const Napi::CallbackInfo& info) {
  const auto env = info.Env();
  if (info.Length() < 1 || !info[0].IsString()) {
    ThrowNamed(env, "TypeError", "glob(filename) requires a string filename.");
  }

  const std::string filename = info[0].As<Napi::String>().Utf8Value();
  char** filenames = nullptr;
  int numberOfFilenames = 0;
  libewf_error_t* error = nullptr;

  const int result = libewf_glob(
    filename.c_str(),
    filename.size(),
    LIBEWF_FORMAT_UNKNOWN,
    &filenames,
    &numberOfFilenames,
    &error
  );
  if (result != 1) {
    ThrowNamed(env, "IOError", ConsumeLibewfError(&error, "unable to glob filenames."));
  }

  Napi::Array values = Napi::Array::New(env, numberOfFilenames);
  for (int index = 0; index < numberOfFilenames; index += 1) {
    values.Set(index, Napi::String::New(env, filenames[index]));
  }

  if (libewf_glob_free(filenames, numberOfFilenames, &error) != 1) {
    ThrowNamed(env, "MemoryError", ConsumeLibewfError(&error, "unable to free glob results."));
  }

  return values;
}

}  // namespace

Napi::Object InitModule(Napi::Env env, Napi::Object exports) {
  NativeHandle::Init(env, exports);
  NativeFileEntry::Init(env, exports);

  exports.Set("checkFileSignature", Napi::Function::New(env, CheckFileSignatureWrapped));
  exports.Set("getVersion", Napi::Function::New(env, GetVersionWrapped));
  exports.Set("glob", Napi::Function::New(env, GlobWrapped));
  return exports;
}

NODE_API_MODULE(node_ewf, InitModule)
