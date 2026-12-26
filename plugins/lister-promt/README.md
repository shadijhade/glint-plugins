# ComfyUI Prompt Viewer

A Glint plugin for viewing prompts and generation metadata embedded in ComfyUI PNG images.

## Features

- **Image Preview** — displays the selected PNG image.
- **Positive Prompt** — extracts and displays prompt text from the ComfyUI prompt graph.
- **Negative Prompt Detection** — checks the workflow for nodes that may represent a negative prompt.
- **Generation Parameters** — displays available generation settings:
  - Seed
  - Steps
  - Sampler
  - Scheduler
  - CFG
- **Models** — displays detected UNET / Checkpoint, CLIP and VAE models.
- **LoRA** — lists detected LoRA models and their strengths.
- **Workflow** — displays the embedded workflow JSON.
- **Copy Actions** — copies the positive prompt, generation parameters and workflow JSON.

## Supported Metadata

The plugin reads the following PNG metadata chunks:

- `tEXt`
- `zTXt`
- `iTXt`

It looks for the ComfyUI `prompt` and `workflow` metadata fields.

## Usage

1. Select a ComfyUI-generated PNG image in Glint.
2. Open the **ComfyUI Prompt** preview.
3. Review the image, prompt, generation parameters and model information.
4. Use the copy buttons to copy the information you need.

## Privacy

All metadata extraction and processing take place locally. Images and metadata are not uploaded to external services.

## Notes

- The information displayed depends on the metadata embedded in the PNG file.
- Some fields may be unavailable depending on the workflow structure.
- Negative Prompt detection is currently based on node identification. The plugin does not extract the actual negative prompt text.
- Generated output from custom nodes may not be available as plain text in the prompt metadata.
