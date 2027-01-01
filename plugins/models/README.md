# Models

Shows 3D models, and makes them ready for a printer, a game or a web page. It reads STL, OBJ, 3MF, GLB, glTF and PLY.
New files are written beside the old ones, which stay as they are.

The preview of a model has one more view, **Model**. Drag to turn it, and use Ctrl and the wheel to see it larger where
the pointer is. Drag with the right button, or hold Shift, to move it aside. Below it stand its dimensions, triangles,
parts, materials, surface and volume, the program that made it, and whether it has holes.

In a folder you see the models themselves in the place of icons, with their own colors, and G-code files show the picture
that the slicer has put into them. Two columns in the list of files show the dimensions and the triangles.

Right-click one or more models and choose:

- **Convert…** To STL, OBJ, 3MF, GLB or PLY. Colors, pictures and parts go along where the format has room for them, and
  the page says what stays behind.
- **Check for printing…** Shows holes, triangles that face inwards and edges that too many triangles share. It also says
  whether the model fits your printer, and how much filament it takes. Repair writes a mended copy.
- **Save pictures…** A PNG of each model as you turn it, in your size, on white, on a color or on nothing.

Good to know:

- STL, OBJ and PLY don't say what their unit is and which way is up. They are taken for millimeters with Z up, and you
  can change both.
- Repair makes the smallest surface that closes a hole. A thin sheet stays open, as nobody knows how thick it should be.
- Surfaces that cut through each other aren't found, nor are walls too thin for a printer.
- Models with more than about fifteen million triangles don't fit into a plugin's memory. Up to six million can be checked.
- Files that are packed with Draco or Meshopt can't be read.
