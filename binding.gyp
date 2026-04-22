{
  "targets": [
    {
      "target_name": "ewf",
      "sources": [
        "native/ewf.cc"
      ],
      "include_dirs": [
        "<!@(node -p \"require('node-addon-api').include\")",
        "<(module_root_dir)/references/libewf/include"
      ],
      "dependencies": [
        "<!@(node -p \"require('node-addon-api').gyp\")"
      ],
      "defines": [
        "NAPI_CPP_EXCEPTIONS"
      ],
      "libraries": [
        "<!@(node ./scripts/libewf-link-flags.mjs)"
      ],
      "cflags_cc": [
        "-std=c++20"
      ],
      "conditions": [
        [
          "OS=='mac'",
          {
            "xcode_settings": {
              "CLANG_CXX_LANGUAGE_STANDARD": "c++20",
              "GCC_ENABLE_CPP_EXCEPTIONS": "YES"
            }
          }
        ],
        [
          "OS=='linux'",
          {}
        ]
      ]
    }
  ]
}
