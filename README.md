# Split the check

Mobile web app to snap a restaurant receipt and split one check (default party of 11, 20% tip).

## How to use

1. Open the site on your phone. Name the people, then take or choose a photo of the receipt (or enter items by hand). On iPhone, picking from Photos keeps the original in your camera roll. After a scan, use Save to Photos (Share sheet → Save Image) so a copy is also in Photos.
2. Optionally create groups (Pitts, Smiths), then fix any scanned lines and the printed Subtotal, Tax, Tip/Gratuity, and Total. Assign items to a group or a person. Shared plates split evenly. Use “Split into N units” for things like 3 margaritas.
3. Open Totals (By group, or By person). If the check already includes gratuity, set Total to the printed total so 20% is not added again. Share, Text, or show the QR. Add a Venmo handle and optional phone numbers for the Text button. Past checks (and their receipt photos) stay on this phone — open one from the start screen, or tap View receipt on Review.

Tip: on iPhone, Share → Add to Home Screen so it opens like an app.

## Notes

- Scanning uses Tesseract.js in the browser. Crumpled, dim, or tiny-print receipts will need a few manual fixes — that’s expected.
- Assignment stays on the phone that scanned the receipt. The guest link/QR shares final amounts only; it is not a live claim board.
- Everything is saved in this phone’s browser storage so a refresh doesn’t wipe the check. Receipt photos are stored on-device (IndexedDB) with Past checks; they are not uploaded to a server.
