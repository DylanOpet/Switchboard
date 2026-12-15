# Sources for bundled notices

The [generator](../notices.mjs) reads legal notices directly from installed packages. These additional files cover dependencies whose registry archives omit a shared license or embed a separate native component. Regenerate `THIRD_PARTY_NOTICES.txt` after a dependency change. Check all new and removed grants against the upstream release.

| File | Source |
| --- | --- |
| `beui-MIT.txt` | [beUI license](https://github.com/starc007/ui-components/blob/main/LICENSE) for the [bundled components and theme](../../docs/beui.md) |
| `webview2-rs-MIT.txt` | [webview2-rs workspace license](https://github.com/wravery/webview2-rs/blob/edc2caf886175ccaebe86078c9cfe1ae2a187328/LICENSE) shared by the COM bindings, sys crate and macros |
| `WebView2-LICENSE.txt`, `WebView2-NOTICE.txt` | [Microsoft.Web.WebView2 1.0.3800.47](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.3800.47), the SDK version matching the Windows loader in `webview2-com-sys` 0.39.1 |
| `objc2-LICENSE.md` | [objc2 workspace licensing notes](https://github.com/madsmtm/objc2/blob/d7d2fa23ceaa5e6096c923b081040e5d81b3b9df/LICENSE.md). The bundled notices include the MIT grant for these crates. |

The generator also reuses the [Dropbox BSD grant](https://github.com/dropbox/rust-alloc-no-stdlib/blob/0a81fd6928ea3b33c8cd484aa4575d50ffb98012/LICENSE) from `alloc-no-stdlib` for its sibling `alloc-stdlib`, the [Boost Software License](https://github.com/DoumanAsh/clipboard-win/blob/a71229f8eab05000491982a0e6b4b3e66b3e0c6c/LICENSE) from `error-code` for `clipboard-win` and MPL 2.0 from `cssparser` for `selectors`. Identical license texts are deduplicated after normalizing line endings and trailing whitespace.
