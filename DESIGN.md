# Caldera Reef

The manta is Raufi Musaddiq’s signature. On entering the reef, light from the wings forms his name in Dela Gothic One. Selecting the name opens Sonar, where the same letter samples become a moving manta and six signals lead to real projects.

## Motion

Keep the light source above the reef and the water behind the name dark. Foreground coral must move farther than the distant water in response to the same pointer movement. The project panels and their text move at different speeds during a swipe. Avoid drawing shadows or panels under opaque screenshots; use the smaller navigation thumbnails until the project comes into view.

The canvas follows input directly during a vertical drag. A release can continue the movement using its recent velocity. Horizontal movement, project taps and tide scrubbing are separate gestures. Keep motion independent of frame count. Pause and reduced motion must leave every action available. There is a text edition at `/#work`, including project links and contact details.

## Artwork

Use the shared `art/` files for screenshots, lettering, the signature and the environment. The desktop renderer also reads `art/native/` for separate reef sprites. The browser composites transparent near coral over the corresponding water view in `web/water/`. Wide, square and tall pairs must register when centered. The upper water patch, manta and floating points use the WebGL2 renderer in `web/renderer/` or the WebGPU pass in `web/src/ui.wgsl`. Preserve the Canvas 2D path.

## Release review

Check the initial frame, the name reveal, slow and fast swipes, the six project choices, the coffee demo, contact and reduced motion. Include a dense phone viewport and a desktop viewport. Check the actual text bounds on WebKit. Verify that the shader compiled before recording WebGPU timings. Real device testing is needed for claims about ProMotion, power or battery life.
