import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { closeSync, mkdtempSync, openSync, rmSync, writeSync } from "node:fs";
import { tmpdir } from "node:os";
//#region src/addon.ts
const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const binaryPackages = {
	"darwin-arm64": "@node-ewf/darwin-arm64",
	"darwin-x64": "@node-ewf/darwin-x64",
	"linux-arm64": "@node-ewf/linux-arm64",
	"linux-x64": "@node-ewf/linux-x64"
};
function resolveBinaryPackage(platform = process.platform, arch = process.arch) {
	const pkg = binaryPackages[`${platform}-${arch}`];
	if (!pkg) throw new Error(`Unsupported platform: ${platform}-${arch}`);
	return pkg;
}
function loadAddon(loader = require, platform = process.platform, arch = process.arch) {
	const pkg = resolveBinaryPackage(platform, arch);
	try {
		return loader(pkg);
	} catch (error) {
		if (loader === require) {
			const localBinaryPath = resolveLocalBinaryPath(platform, arch);
			if (localBinaryPath !== null) return loader(localBinaryPath);
		}
		if (isModuleNotFoundError(error)) throw new Error(`Unable to load node-ewf native addon for ${platform}-${arch}. Missing optional dependency ${pkg}.`, { cause: error });
		throw error;
	}
}
function isModuleNotFoundError(error) {
	return typeof error === "object" && error !== null && "code" in error && error.code === "MODULE_NOT_FOUND";
}
function resolveLocalBinaryPath(platform, arch) {
	for (const candidate of [join(here, "..", "packages", "@node-ewf", `${platform}-${arch}`, "ewf.node"), join(here, "..", "..", "@node-ewf", `${platform}-${arch}`, "ewf.node")]) try {
		require.resolve(candidate);
		return candidate;
	} catch {}
	return null;
}
const addon = loadAddon();
//#endregion
//#region src/constants.ts
const compression_methods = Object.freeze({
	BZIP2: 2,
	DEFLATE: 1,
	NONE: 0
});
const media_flags = Object.freeze({
	FASTBLOC: 4,
	PHYSICAL: 2,
	TABLEAU: 8
});
const media_types = Object.freeze({
	FIXED: 1,
	MEMORY: 16,
	OPTICAL: 3,
	REMOVABLE: 0,
	SINGLE_FILES: 14
});
//#endregion
//#region src/errors.ts
var ValueError = class extends Error {
	constructor(message, options) {
		super(message, options);
		this.name = "ValueError";
	}
};
var IOError = class extends Error {
	constructor(message, options) {
		super(message, options);
		this.name = "IOError";
	}
};
var MemoryError = class extends Error {
	constructor(message, options) {
		super(message, options);
		this.name = "MemoryError";
	}
};
function coerceError(error) {
	if (error instanceof ValueError || error instanceof IOError || error instanceof MemoryError || error instanceof TypeError) throw error;
	if (error instanceof Error) {
		if (error.name === "ValueError") throw new ValueError(error.message, { cause: error });
		if (error.name === "MemoryError") throw new MemoryError(error.message, { cause: error });
		if (error.name === "TypeError") throw new TypeError(error.message, { cause: error });
		throw new IOError(error.message, { cause: error });
	}
	throw new IOError(String(error));
}
//#endregion
//#region src/file-objects.ts
function assertValidFileObject(fileObject, index) {
	if (!fileObject || typeof fileObject !== "object") throw new TypeError(`file_objects[${index}] must be an object.`);
	const maybeFileObject = fileObject;
	if (typeof maybeFileObject.read !== "function") throw new TypeError(`file_objects[${index}] must provide read(buffer, offset, length, position).`);
	if (typeof maybeFileObject.getSize !== "function") throw new TypeError(`file_objects[${index}] must provide getSize().`);
	if (maybeFileObject.close !== void 0 && typeof maybeFileObject.close !== "function") throw new TypeError(`file_objects[${index}].close must be a function when provided.`);
}
function materializeFileObjects(fileObjects) {
	const root = mkdtempSync(join(tmpdir(), "node-ewf-"));
	const filenames = [];
	try {
		for (const [index, fileObject] of fileObjects.entries()) {
			assertValidFileObject(fileObject, index);
			const filename = join(root, `segment.${String(index + 1).padStart(2, "0")}.E${String(index + 1).padStart(2, "0")}`);
			writeFileObject(filename, fileObject);
			filenames.push(filename);
		}
	} catch (error) {
		rmSync(root, {
			force: true,
			recursive: true
		});
		throw error;
	}
	return {
		cleanup() {
			rmSync(root, {
				force: true,
				recursive: true
			});
		},
		filenames
	};
}
function writeFileObject(filename, fileObject) {
	const fd = openSync(filename, "w");
	const size = fileObject.getSize();
	if (size < 0n) throw new ValueError("file object size cannot be negative.");
	try {
		const chunk = Buffer.allocUnsafe(1024 * 1024);
		let position = 0n;
		while (position < size) {
			const remaining = size - position;
			const length = Number(remaining > BigInt(chunk.byteLength) ? BigInt(chunk.byteLength) : remaining);
			const bytesRead = fileObject.read(chunk, 0, length, position);
			if (!Number.isInteger(bytesRead) || bytesRead < 0 || bytesRead > length) throw new ValueError("file object read() must return a byte count within the requested range.");
			if (bytesRead === 0) throw new ValueError("file object read() returned 0 before reaching getSize().");
			writeSync(fd, chunk, 0, bytesRead);
			position += BigInt(bytesRead);
		}
	} finally {
		closeSync(fd);
	}
}
//#endregion
//#region src/index.ts
function normalizeMode(mode) {
	const actualMode = mode ?? "r";
	if (![
		"r",
		"rb",
		"w",
		"wb",
		"a",
		"ab"
	].includes(actualMode)) throw new ValueError(`unsupported mode: ${actualMode}.`);
	return actualMode;
}
function withNativeErrors(callback) {
	try {
		return callback();
	} catch (error) {
		coerceError(error);
	}
}
var file_entries = class {
	#getItem;
	#length;
	constructor(length, getItem) {
		this.#getItem = getItem;
		this.#length = length;
		return new Proxy(this, { get: (target, property, receiver) => {
			if (property === "length") return target.length;
			if (property === Symbol.iterator) return target[Symbol.iterator].bind(target);
			if (property === "at") return target.at.bind(target);
			if (typeof property === "string" && /^\d+$/.test(property)) return target.at(Number(property));
			return Reflect.get(target, property, receiver);
		} });
	}
	at(index) {
		if (index < 0 || index >= this.#length) return;
		return this.#getItem(index);
	}
	get length() {
		return this.#length;
	}
	*[Symbol.iterator]() {
		for (let index = 0; index < this.#length; index += 1) yield this.#getItem(index);
	}
};
var file_entry = class file_entry {
	#native;
	constructor(nativeFileEntry) {
		this.#native = nativeFileEntry;
	}
	get access_time() {
		return withNativeErrors(() => this.#native.get_access_time());
	}
	get creation_time() {
		return withNativeErrors(() => this.#native.get_creation_time());
	}
	get entry_modification_time() {
		return withNativeErrors(() => this.#native.get_entry_modification_time());
	}
	get md5_hash_value() {
		return withNativeErrors(() => this.#native.get_hash_value_md5());
	}
	get modification_time() {
		return withNativeErrors(() => this.#native.get_modification_time());
	}
	get name() {
		return withNativeErrors(() => this.#native.get_name());
	}
	get number_of_sub_file_entries() {
		return withNativeErrors(() => this.#native.get_number_of_sub_file_entries());
	}
	get sha1_hash_value() {
		return withNativeErrors(() => this.#native.get_hash_value_sha1());
	}
	get size() {
		return withNativeErrors(() => this.#native.get_size());
	}
	get sub_file_entries() {
		return withNativeErrors(() => new file_entries(this.#native.get_number_of_sub_file_entries(), (index) => new file_entry(this.#native.get_sub_file_entry(index))));
	}
	get_access_time() {
		return this.access_time;
	}
	get_access_time_as_integer() {
		return withNativeErrors(() => this.#native.get_access_time_as_integer());
	}
	get_creation_time() {
		return this.creation_time;
	}
	get_creation_time_as_integer() {
		return withNativeErrors(() => this.#native.get_creation_time_as_integer());
	}
	get_entry_modification_time() {
		return this.entry_modification_time;
	}
	get_entry_modification_time_as_integer() {
		return withNativeErrors(() => this.#native.get_entry_modification_time_as_integer());
	}
	get_hash_value_md5() {
		return this.md5_hash_value;
	}
	get_hash_value_sha1() {
		return this.sha1_hash_value;
	}
	get_modification_time() {
		return this.modification_time;
	}
	get_modification_time_as_integer() {
		return withNativeErrors(() => this.#native.get_modification_time_as_integer());
	}
	get_name() {
		return this.name;
	}
	get_number_of_sub_file_entries() {
		return this.number_of_sub_file_entries;
	}
	get_offset() {
		return withNativeErrors(() => this.#native.get_offset());
	}
	get_size() {
		return this.size;
	}
	get_sub_file_entry(index) {
		return withNativeErrors(() => new file_entry(this.#native.get_sub_file_entry(index)));
	}
	read(size) {
		return this.read_buffer(size);
	}
	read_buffer(size) {
		return withNativeErrors(() => this.#native.read_buffer(size));
	}
	read_buffer_at_offset(size, offset) {
		return withNativeErrors(() => this.#native.read_buffer_at_offset(size, offset));
	}
	seek(offset, whence) {
		this.seek_offset(offset, whence);
	}
	seek_offset(offset, whence) {
		withNativeErrors(() => this.#native.seek_offset(offset, whence));
	}
	tell() {
		return this.get_offset();
	}
};
var handle = class {
	#native;
	#cleanup = null;
	constructor() {
		this.#native = new addon.NativeHandle();
	}
	get bytes_per_sector() {
		return withNativeErrors(() => this.#native.get_bytes_per_sector());
	}
	get chunk_size() {
		return withNativeErrors(() => this.#native.get_chunk_size());
	}
	get compression_method() {
		return withNativeErrors(() => this.#native.get_compression_method());
	}
	get error_granularity() {
		return withNativeErrors(() => this.#native.get_error_granularity());
	}
	get format() {
		return withNativeErrors(() => this.#native.get_format());
	}
	get header_codepage() {
		return withNativeErrors(() => this.#native.get_header_codepage());
	}
	set header_codepage(codepage) {
		withNativeErrors(() => this.#native.set_header_codepage(codepage));
	}
	get media_flags() {
		return withNativeErrors(() => this.#native.get_media_flags());
	}
	get media_size() {
		return withNativeErrors(() => this.#native.get_media_size());
	}
	get media_type() {
		return withNativeErrors(() => this.#native.get_media_type());
	}
	get number_of_sectors() {
		return withNativeErrors(() => this.#native.get_number_of_sectors());
	}
	get sectors_per_chunk() {
		return withNativeErrors(() => this.#native.get_sectors_per_chunk());
	}
	close() {
		try {
			withNativeErrors(() => this.#native.close());
		} finally {
			this.#cleanup?.();
			this.#cleanup = null;
		}
	}
	get_bytes_per_sector() {
		return this.bytes_per_sector;
	}
	get_chunk_size() {
		return this.chunk_size;
	}
	get_compression_method() {
		return this.compression_method;
	}
	get_error_granularity() {
		return this.error_granularity;
	}
	get_format() {
		return this.format;
	}
	get_hash_value(identifier) {
		return withNativeErrors(() => this.#native.get_hash_value(identifier));
	}
	get_hash_values() {
		return withNativeErrors(() => this.#native.get_hash_values());
	}
	get_header_codepage() {
		return this.header_codepage;
	}
	get_header_value(identifier) {
		return withNativeErrors(() => this.#native.get_header_value(identifier));
	}
	get_header_values() {
		return withNativeErrors(() => this.#native.get_header_values());
	}
	get_media_flags() {
		return this.media_flags;
	}
	get_media_size() {
		return this.media_size;
	}
	get_media_type() {
		return this.media_type;
	}
	get_number_of_sectors() {
		return this.number_of_sectors;
	}
	get_offset() {
		return withNativeErrors(() => this.#native.get_offset());
	}
	get_root_file_entry() {
		return withNativeErrors(() => new file_entry(this.#native.get_root_file_entry()));
	}
	get_sectors_per_chunk() {
		return this.sectors_per_chunk;
	}
	open(filenames, mode) {
		this.#cleanup?.();
		this.#cleanup = null;
		withNativeErrors(() => this.#native.open([...filenames], normalizeMode(mode)));
	}
	open_file_objects(fileObjects, mode) {
		const actualMode = normalizeMode(mode);
		if (actualMode !== "r" && actualMode !== "rb") throw new ValueError("open_file_objects currently supports read-only adapters.");
		for (const [index, fileObject] of fileObjects.entries()) assertValidFileObject(fileObject, index);
		this.#cleanup?.();
		const materialized = materializeFileObjects(fileObjects);
		this.#cleanup = materialized.cleanup;
		try {
			withNativeErrors(() => this.#native.open(materialized.filenames, actualMode));
		} catch (error) {
			this.#cleanup?.();
			this.#cleanup = null;
			throw error;
		}
	}
	read(size) {
		return this.read_buffer(size);
	}
	read_buffer(size) {
		return withNativeErrors(() => this.#native.read_buffer(size));
	}
	read_buffer_at_offset(size, offset) {
		return withNativeErrors(() => this.#native.read_buffer_at_offset(size, offset));
	}
	seek(offset, whence) {
		this.seek_offset(offset, whence);
	}
	seek_offset(offset, whence) {
		withNativeErrors(() => this.#native.seek_offset(offset, whence));
	}
	set_header_codepage(codepage) {
		this.header_codepage = codepage;
	}
	signal_abort() {
		withNativeErrors(() => this.#native.signal_abort());
	}
	tell() {
		return this.get_offset();
	}
	write(buffer) {
		this.write_buffer(buffer);
	}
	write_buffer(buffer) {
		withNativeErrors(() => this.#native.write_buffer(buffer));
	}
	write_buffer_at_offset(buffer, offset) {
		withNativeErrors(() => this.#native.write_buffer_at_offset(buffer, offset));
	}
};
function check_file_signature(filename) {
	return withNativeErrors(() => addon.checkFileSignature(filename));
}
function check_file_signature_file_object(fileObject) {
	assertValidFileObject(fileObject, 0);
	const materialized = materializeFileObjects([fileObject]);
	try {
		return check_file_signature(materialized.filenames[0]);
	} finally {
		materialized.cleanup();
	}
}
function get_version() {
	return withNativeErrors(() => addon.getVersion());
}
function glob(filename) {
	return withNativeErrors(() => addon.glob(filename));
}
function open(filenames, mode) {
	const ewfHandle = new handle();
	ewfHandle.open(filenames, mode);
	return ewfHandle;
}
function open_file_objects(fileObjects, mode) {
	const ewfHandle = new handle();
	ewfHandle.open_file_objects(fileObjects, mode);
	return ewfHandle;
}
//#endregion
export { IOError, MemoryError, ValueError, check_file_signature, check_file_signature_file_object, compression_methods, file_entries, file_entry, get_version, glob, handle, media_flags, media_types, open, open_file_objects };

//# sourceMappingURL=index.js.map