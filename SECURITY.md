# Security policy

## Supported versions

Security fixes are made for the latest minor release (currently **1.5.x**). Please upgrade to the latest version before reporting.

| Version | Supported |
|---------|-----------|
| 1.5.x | Yes |
| < 1.5 | No |

## Reporting a vulnerability

Please **do not** open a public issue for security problems (for example a way to get scripts, unsafe links, unsafe styles or unchecked images past the sanitizer).

Report it privately through GitHub: open the repository's **Security** tab and choose **Report a vulnerability**. Include the version, the browser, the input that triggers the problem (HTML, a pasted or dropped file, an API call) and what happens.

You'll get an acknowledgement within 7 days. Confirmed problems are fixed in a patch release as soon as possible, and you'll be credited in the advisory unless you prefer not to be.

## Scope

The editor sanitizes the HTML it accepts and produces, and checks image files in the browser. It can't protect a server: content and uploads can be sent to your API without the editor, so your server must still sanitize stored HTML and validate uploads. See the [security guide](docs/security.md).
