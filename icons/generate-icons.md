# Generating Extension Icons

The extension needs PNG icons at these sizes: 16x16, 32x32, 48x48, 128x128

## Option 1: Use the SVG directly (for development)
For quick testing, you can use online tools to convert `icon.svg` to PNG:
- https://svgtopng.com/
- https://cloudconvert.com/svg-to-png

## Option 2: Using ImageMagick (if installed)
```bash
convert -background none icons/icon.svg -resize 16x16 icons/icon16.png
convert -background none icons/icon.svg -resize 32x32 icons/icon32.png
convert -background none icons/icon.svg -resize 48x48 icons/icon48.png
convert -background none icons/icon.svg -resize 128x128 icons/icon128.png
```

## Option 3: Using Inkscape (if installed)
```bash
inkscape icons/icon.svg -w 16 -h 16 -o icons/icon16.png
inkscape icons/icon.svg -w 32 -h 32 -o icons/icon32.png
inkscape icons/icon.svg -w 48 -h 48 -o icons/icon48.png
inkscape icons/icon.svg -w 128 -h 128 -o icons/icon128.png
```

## Option 4: Using rsvg-convert (librsvg)
```bash
rsvg-convert icons/icon.svg -w 16 -h 16 -o icons/icon16.png
rsvg-convert icons/icon.svg -w 32 -h 32 -o icons/icon32.png
rsvg-convert icons/icon.svg -w 48 -h 48 -o icons/icon48.png
rsvg-convert icons/icon.svg -w 128 -h 128 -o icons/icon128.png
```
