{
  "targets": [
    {
      "target_name": "node_ewf",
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
      "cflags_cc": [
        "-std=c++20"
      ],
      "conditions": [
        [
          "OS=='mac'",
          {
            "libraries": [
              "<(module_root_dir)/vendor/lib/libewf.dylib"
            ],
            "xcode_settings": {
              "CLANG_CXX_LANGUAGE_STANDARD": "c++20",
              "GCC_ENABLE_CPP_EXCEPTIONS": "YES",
              "OTHER_LDFLAGS": [
                "-Wl,-rpath,@loader_path/../../vendor/lib"
              ]
            }
          }
        ],
        [
          "OS=='linux'",
          {
            "libraries": [
              "<(module_root_dir)/vendor/lib/libewf.so"
            ],
            "ldflags": [
              "-Wl,-rpath,$$ORIGIN/../../vendor/lib"
            ]
          }
        ]
      ]
    }
  ]
}
