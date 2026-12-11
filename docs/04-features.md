# 4. Features and controls

[Contents](README.md) · Previous: [3. Development](03-development.md) · Next: [5. Storage](05-storage.md)

## 4.1 Navigation

- Drag, wheel or two fingers: pan. Ctrl + wheel, pinch or `+` / `-`: zoom. A pinch on the interface does nothing (`touch-action: pan-x pan-y`, and `gesturestart` stopped for Safari): only the board zooms.
- On load, the view opens on 0, 0. Recenter (`0`), button / keyboard zoom and jumps are animated; a far jump starts a few screens before the target.
- Minimap (top right, hidden on small touch screens): drag to pan, click to fly there.
- The coordinates (top left) follow the pointer or the keyboard cursor, with the history of that pixel.
- Phones (small touch screens): no X / Y panel and no minimap, the board is navigated by hand.
- Bottom-right buttons: zoom in / out, back to 0, 0 (`0`), download, report a drawing (flag) and a bug (bug icon) (sign-in on), grid (`G`, pressed when shown; remembered in the browser: a line every pixel once zoomed in, darker ones every 10 and every 100 pixels at any zoom where they stay 16 px apart; two levels at most at a time), night mode (`N`, pressed when on; off by default, remembered: the board is dimmed, the minimap and the panels stay as they are), shortcut list (`?`, hidden on small touch screens).

## 4.2 Painting

- Click (without dragging): paint a pixel with the selected colour. Outside the 640 × 360 world (grey area), nothing is painted.
- The cursor shows what a click would do: pointing hand = paint, open hand = outside the world (pan only), forbidden = no pixel left or offline, closed hand while dragging, crosshair = drawing a moderation zone, move / resize arrows on a template being placed.
- Keyboard: arrows move a cursor (Shift: 10 pixels, the view follows), Enter or Space paints. The arrows give the board the focus, so Enter paints even right after a click on a button.
- Bottom toolbar: palette button (`C`), showing the current colour and its name (never colour alone); the colour is remembered in the browser (black the first time). Clicking a colour picks it and closes the palette; arrow keys browse it, Escape closes it. Then the template button.
- No quota: a pixel per click, as fast as you like; only a pace no human reaches closes the connection (see [7. Protections](07-protections.md)).
- Board tools (report, zones, template being placed) show a bar at the top centre and an accent frame round the whole screen while a click on the board does something else than painting; the bar's close cross or Escape ends them.

## 4.3 Template

The « Modèle » button (layers icon, right of the colour) lays any image over the board as a guide to paint by.

- The image is shrunk to 100 pixels wide at most and turned into palette colours. Blown-up pixel art, such as a 64 × 64 sprite saved at 2000 × 2000, is first brought back to its own pixels and kept at that size, up to the board's width: the cell grid, possibly fractional, is read from the colour changes and each cell takes its dominant colour, after [unfake.js](https://github.com/jenissimo/unfake.js); announced « Pixel art de 64 × 64 pixels détecté ».
- Only in this browser: nothing is sent, other players do not see it. Remembered in `localStorage` (`pixels:template`, the shrunk image as a PNG, so a resize after a reload starts from it, not from the original).
- Each of its pixels is a small opaque dot in the middle of the board pixel (a third of its width, half once zoomed out below 6 px per pixel), so the board shows around it; never drawn whole and opaque, since it would look painted.
- Placing (right after picking the image, or whenever the button is pressed again with one laid): it is framed with a handle on each corner, and the whole picture shows at half opacity under its dots, to judge what it will look like painted; its size in board pixels (« 48 × 27 ») shows in a pill centred on the frame's bottom edge (its top edge near the bottom of the screen), following a resize as it goes. Pressing the button with one laid also brings the view onto it, whole, between the bar and the bottom toolbar. Dragging it moves it, dragging a corner resizes it with the opposite corner fixed and its proportions kept (up to the board's width); the arrows move it by a pixel (ten with Shift) instead of the cursor; it never leaves the board (one bigger than it sticks to its top-left edge); « − » / « + » in the bar step through round scales of the original image (¼, ⅓, ½, ×1, ×2, ×3…), so pixel art keeps whole pixels; below ¼ (a photo), by a tenth. A « × » field shows that scale and takes a typed one.
- The bar shows a thumbnail of the template beside its « Position » and « Taille » rows, with « Supprimer » and « Partager » below. The rows give its position (x, y of its top-left pixel) and its width, in fields that follow it while it is dragged: to share a template, send the image with these three numbers; typed in (Enter or leaving the field), they put it at that exact spot and size. The height follows the width.
- « Partager » (tooltip « Envoie ce modèle à d'autres. ») sends the image (blown up to about 1000 px wide, square pixels) through the system share sheet, with a text giving x, y, the width and the site's address. The file is named `pixelnul-modele-x30-y7-l16.png`: importing a file named like this lays the template at that position and width. Where files cannot be shared (desktop Firefox), the image is downloaded and the text copied.
- It is there as soon as the image is picked, and every change applies at once: nothing to validate. The close cross, Escape, Enter, a click off it or the button again close the bar: clicks paint again. « Supprimer » (red) deletes it; the bar stays, back to picking an image, focus on its button.
- `M` opens the template tool while there is no template. Once laid, an eye button next to « Modèle » (or `M`) hides or shows it, pressed while hidden (remembered; the next edit shows it again, the eye greyed meanwhile).
- A pipette button after the eye (« Suivre le modèle », pressed while on, remembered; greyed while the template is hidden or being placed): a click on a pixel the template covers paints the template's colour there, announced « … (modèle) »; elsewhere the picked colour. The palette stays as it is.
- Over a pixel it covers that has another colour, the pixel panel (top left) shows an arrow to the colour it wants there, drawn like the template on the board (the wanted colour as a dot in the middle of the pixel's), and the keyboard cursor's announcement ends with « modèle : » and its name.

## 4.4 Pixel history, stats and download

- Hovering a pixel shows its colour, roughly when it was last painted (« il y a 12 min », « il y a 3 h », « il y a 2 jours », then only roughly past a week: « il y a plus de 2 semaines », « il y a plus d'un mois »…) and by whom (pseudo). How many times it was painted is only announced to screen readers, to keep the panel short.
- Stats (site panel): paints in total, share of the board painted (« de pixels pas nuls »), colours on the board, the most disputed pixel.
- Download: an image of the whole board, ×1 to ×4 (pixels stay square), in PNG (lossless: pixels stay sharp). Built in the browser from the chunks.
- No heatmap view in the front any more, but the server still counts every pixel's paints and serves them (`GET /api/boards/{id}/heat/{cx}/{cy}`): the view can come back (it was removed after commit `1c6208e`).

## 4.5 Accounts

When a sign-in provider is configured (Google, Discord, GitHub): watching is free, painting needs a sign-in and a pseudo chosen at the first one. The account menu changes the pseudo (its rules listed under the field: characters, uniqueness, once a week, reserved names), signs out, or deletes the account (its past pixels stay, anonymous). Without any provider configured, anyone can paint, counted by IP.

Pseudo rules are in [6.2](06-api.md#62-sign-in-and-account).

## 4.6 Reports

With sign-in on, anyone, signed in or not, can report:

- **a drawing**: the flag turns the next click (or Enter) on the board into picking the drawing to report, then asks why (the close cross or Escape gives up);
- **a bug**: the bug button asks for a description only, and sends the view centre.

## 4.7 Moderation

Accounts listed in `ADMIN_IDS` see a « Modération » button, opening a dialog in tabs:

- « Signalements » lists the pending reports, newest first (« Voir » flies there, a report can be dismissed).
- « Toile » holds the board tools:
  - « Repeindre ou effacer des zones » turns the board into a selection tool: drag, or pick two corners (click or Enter), to draw as many zones as needed, then fill them all in the chosen colour, or « Effacer » them (white, colour 0: never painted, and with no history left), one `fill` per zone. The other mouse buttons, the wheel and the arrows still move the view; the close cross or Escape goes back to painting.
  - « Poser l'accueil » lays `web/src/assets/welcome.png` (the cat and « Salut ! », made with `tools/pixeltext.py`) back on 0, 0. The browser lays it as rectangles (runs of one colour along a row, stacked when the next rows repeat them), one `fill` each; its transparent pixels leave the board as it is.
- « Joueurs » bans an account by pseudo, or lifts the ban.

There is no per-paint history: moderation paints over, and a fill erases the history of the pixels it covers. Routes: [6.5](06-api.md#65-moderation).

## 4.8 Accessibility

Every control has a name (colours have French names), the board announces the targeted and painted pixels to screen readers, and animations are disabled when the system asks for reduced motion.
