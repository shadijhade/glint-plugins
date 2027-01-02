## 2.0.0

- All of it is faster: a large model opens in less than half the time, and so do thumbnails, the check for printing, Repair and
  new files
- Models take about half as much memory as before, so larger ones fit
- It is a program of its own now and no longer needs Deno. It needs Glint 1.3.2. What you have set stays

## 1.3.1

- Repair no longer spoils closed models that have very thin triangles in them
- Repair also closes a crack where another part of the model touches it
- Some 3MF, OBJ and PLY files open now that didn't before, and others have all of their colors and pictures
- Where only some corners of a triangle have a color, the others have that of the material
- Glass stays as clear as it is when its points have colors
- A GLB without its data says so, and a small 3MF can't fill up the memory any more

## 1.3.0

- Folders show the models themselves in the place of icons, with their own colors
- G-code files show the picture that the slicer has put into them

## 1.2.0

- Its pages are in all of Glint's languages too

## 1.1.0

- A model can be moved aside: drag with the right button, or hold Shift
- Ctrl and the wheel show it larger where the pointer is
- The color behind saved pictures can be picked
- Glint's menus and lists show it in all of Glint's languages
