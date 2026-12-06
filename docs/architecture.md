# Architecture and export format

Both plugin and REST imports target the version `1.0.0` canonical `DesignDocument`. Plugin ZIPs have `manifest.json`, `design.json`, and asset files under `assets/images`, `assets/icons`, or `assets/fonts`. The manifest records export version and page IDs. This format is experimental; the implementation supports a subset of the planned metadata.

The backend validates the package and stores project metadata in SQLite and source/generated files on disk. Page analysis proposes mappings for top-level frames; the user reviews them before the generator writes a static site and report. The report validation checks for a homepage, basic internal references, nonempty pages, CSS/JS and a responsive stylesheet. It does not parse HTML, test layouts or verify all fonts. Export packages with missing declared assets are marked partial.

ZIP files are limited by compressed size, entry count, uncompressed size and checked paths, but resource exhaustion and malicious content defenses require further security testing. The preview uses an iframe sandbox and CSP; the application has no user authentication and must not be deployed publicly.

The screenshot comparison module is only a stub and performs no comparison. Responsive CSS is generic and supplied mobile/tablet variants are not used. Some node features are lost or approximated. AI uses an optional OpenAI-compatible endpoint solely for a naming suggestion; no Figma credentials are passed to it. All these areas require substantial additional work.
