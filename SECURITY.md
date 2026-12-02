# Security

This project is experimental. Its helper turns off the autoconfig sandbox and runs with full
browser privileges. A bug here could be more serious than a bug in a normal extension.

- Installed files are in the Firefox program folder, which needs administrator rights to edit.
- Panels run as ordinary web content and only load `http` and `https` addresses.
- The project does not read or store passwords and does not change site headers or cookies.
- It connects directly to the sites in the panels. It has no server of its own.
- The release is not code-signed. The SHA-256 file detects a damaged download, but it does not
  prove who made it.

Please do not post private details, cookies or passwords in an issue.
