import { inflate, plugin, ui, type Value } from "glint";
import { say } from "./words.ts";

type JsonObject = Record<string, any>;
type ComfyNode = { class_type?: string; inputs?: JsonObject };
type Metadata = { prompt?: JsonObject; workflow?: JsonObject };

const MAX_METADATA_BYTES = 16 * 1024 * 1024;
const decoder = new TextDecoder("utf-8");

function parseComfyJson(text: string): any {
    // ComfyUI prompt serialization can contain JavaScript's non-standard NaN / Infinity values.
    const normalized = text.replace(/(^|[:,\[\s])(-?Infinity|NaN)(?=\s*[,}\]])/g, "$1null");
    return JSON.parse(normalized);
}

function readZeroTerminated(bytes: Uint8Array, from: number): { text: string; next: number } | null {
    let end = from;
    while (end < bytes.length && bytes[end] !== 0) end += 1;
    if (end >= bytes.length) return null;
    return { text: decoder.decode(bytes.subarray(from, end)), next: end + 1 };
}

function parsePngMetadata(bytes: Uint8Array): Metadata {
    const signature = [137, 80, 78, 71, 13, 10, 26, 10];
    if (bytes.length < 8 || signature.some((value, index) => bytes[index] !== value)) {
        throw new Error(say("This file isn't a valid PNG."));
    }

    const result: Metadata = {};
    let offset = 8;
    let totalMetadata = 0;

    while (offset + 12 <= bytes.length) {
        const length = new DataView(bytes.buffer, bytes.byteOffset + offset, 4).getUint32(0, false);
        const type = decoder.decode(bytes.subarray(offset + 4, offset + 8));
        const dataStart = offset + 8;
        const dataEnd = dataStart + length;
        const next = dataEnd + 4;
        if (dataEnd > bytes.length || next > bytes.length) break;

        if (type === "tEXt" || type === "zTXt" || type === "iTXt") {
            const chunk = bytes.subarray(dataStart, dataEnd);
            let keyword: string | undefined;
            let value: Uint8Array | undefined;

            if (type === "tEXt") {
                const key = readZeroTerminated(chunk, 0);
                if (key) {
                    keyword = key.text;
                    value = chunk.subarray(key.next);
                }
            } else if (type === "zTXt") {
                const key = readZeroTerminated(chunk, 0);
                if (key && key.next + 1 <= chunk.length && chunk[key.next] === 0) {
                    keyword = key.text;
                    value = inflate(chunk.subarray(key.next + 1), { format: "zlib", most: MAX_METADATA_BYTES }).bytes;
                }
            } else {
                const key = readZeroTerminated(chunk, 0);
                if (key && key.next + 2 <= chunk.length) {
                    const compressed = chunk[key.next] === 1;
                    const method = chunk[key.next + 1];
                    const language = readZeroTerminated(chunk, key.next + 2);
                    const translated = language && readZeroTerminated(chunk, language.next);
                    if (language && translated && (!compressed || method === 0)) {
                        keyword = key.text;
                        const raw = chunk.subarray(translated.next);
                        value = compressed
                            ? inflate(raw, { format: "zlib", most: MAX_METADATA_BYTES }).bytes
                            : raw;
                    }
                }
            }

            if (keyword && value && (keyword === "prompt" || keyword === "workflow")) {
                totalMetadata += value.length;
                if (totalMetadata > MAX_METADATA_BYTES) throw new Error(say("This PNG has more than 16 MB of metadata."));
                const text = decoder.decode(value);
                try {
                    const parsed = parseComfyJson(text);
                    if (keyword === "prompt") result.prompt = parsed;
                    else result.workflow = parsed;
                } catch {
                    // A malformed metadata field is ignored; the other field may still be usable.
                }
            }
        }

        offset = next;
        if (type === "IEND") break;
    }

    return result;
}

function nodesOf(prompt: JsonObject | undefined): Record<string, ComfyNode> {
    return prompt && typeof prompt === "object" ? prompt as Record<string, ComfyNode> : {};
}

function nodeInputs(node: ComfyNode): JsonObject {
    return node.inputs && typeof node.inputs === "object" ? node.inputs : {};
}

function firstNode(nodes: Record<string, ComfyNode>, predicate: (node: ComfyNode) => boolean): ComfyNode | undefined {
    return Object.values(nodes).find(predicate);
}

function textFromGraph(nodes: Record<string, ComfyNode>): string {
    const direct = Object.values(nodes)
        .filter((node) => (node.class_type ?? "").includes("AUSBOSS_NODES_Text"))
        .map((node) => nodeInputs(node).text)
        .find((value) => typeof value === "string" && value.trim().length > 0);
    if (typeof direct === "string") return direct;

    const visited = new Set<string>();
    const resolve = (value: unknown, depth = 0): string | undefined => {
        if (typeof value === "string") return value;
        if (!Array.isArray(value) || typeof value[0] !== "string" || depth > 20) return undefined;
        const id = value[0];
        if (visited.has(id)) return undefined;
        visited.add(id);
        const node = nodes[id];
        if (!node) return undefined;
        const inputs = nodeInputs(node);
        const type = node.class_type ?? "";

        if (typeof inputs.text === "string") return inputs.text;
        if (type.includes("ComfySwitchNode")) {
            const enabled = inputs.switch;
            const selected = typeof enabled === "boolean" ? enabled : undefined;
            if (selected !== undefined) return resolve(selected ? inputs.on_true : inputs.on_false, depth + 1);
            return resolve(inputs.on_false, depth + 1) ?? resolve(inputs.on_true, depth + 1);
        }
        if (type.includes("StringFormat") && typeof inputs.f_string === "string") {
            let formatted = inputs.f_string;
            for (const [key, part] of Object.entries(inputs)) {
                if (key.startsWith("values.")) {
                    const resolved = resolve(part, depth + 1);
                    if (resolved !== undefined) formatted = formatted.replaceAll(`{${key.slice(7)}}`, resolved);
                }
            }
            return formatted;
        }
        for (const part of Object.values(inputs)) {
            const resolved = resolve(part, depth + 1);
            if (resolved !== undefined && resolved.trim()) return resolved;
        }
        return undefined;
    };

    const encoder = firstNode(nodes, (node) => (node.class_type ?? "").includes("CLIPTextEncode"));
    return encoder ? resolve(nodeInputs(encoder).text) ?? "" : "";
}

function resolveScalar(value: unknown, nodes: Record<string, ComfyNode>, depth = 0, seen = new Set<string>()): unknown {
    if (!Array.isArray(value) || typeof value[0] !== "string" || depth > 20) return value;
    const id = value[0];
    if (seen.has(id)) return undefined;
    seen.add(id);
    const node = nodes[id];
    if (!node) return undefined;
    const inputs = nodeInputs(node);
    const type = node.class_type ?? "";
    if (type.includes("Seed") && inputs.seed !== undefined) return resolveScalar(inputs.seed, nodes, depth + 1, seen);
    if (type.includes("Primitive") && inputs.value !== undefined) return inputs.value;
    if (type.includes("RandomNoise") && inputs.noise_seed !== undefined) return resolveScalar(inputs.noise_seed, nodes, depth + 1, seen);
    if (type.includes("ComfySwitchNode")) {
        if (typeof inputs.switch === "boolean") return resolveScalar(inputs.switch ? inputs.on_true : inputs.on_false, nodes, depth + 1, seen);
        return resolveScalar(inputs.on_false, nodes, depth + 1, seen) ?? resolveScalar(inputs.on_true, nodes, depth + 1, seen);
    }
    for (const candidate of Object.values(inputs)) {
        const found = resolveScalar(candidate, nodes, depth + 1, seen);
        if (found !== undefined && (typeof found === "string" || typeof found === "number" || typeof found === "boolean")) return found;
    }
    return undefined;
}

function extractLoras(nodes: Record<string, ComfyNode>): string[] {
    const found: string[] = [];
    for (const node of Object.values(nodes)) {
        const inputs = nodeInputs(node);
        if (inputs.loras === undefined) continue;
        let entries: any;
        try {
            entries = typeof inputs.loras === "string" ? JSON.parse(inputs.loras) : inputs.loras;
        } catch {
            continue;
        }
        if (!Array.isArray(entries)) continue;
        for (const lora of entries) {
            if (!lora || typeof lora.name !== "string") continue;
            const enabled = lora.enabled !== false;
            const strength = Number(lora.strength ?? 1);
            const clipStrength = Number(lora.strength_clip ?? strength);
            const state = !enabled ? say("off") : strength === 0 && clipStrength === 0 ? say("strength 0") : `model ${strength}, CLIP ${clipStrength}`;
            found.push(`${lora.name} — ${state}`);
        }
    }
    return [...new Set(found)];
}

function extractMetadata(metadata: Metadata) {
    const nodes = nodesOf(metadata.prompt);
    const prompt = textFromGraph(nodes);
    const seedNode = firstNode(nodes, (node) => (node.class_type ?? "").includes("AUSBOSS_NODES_Seed"));
    const randomNode = firstNode(nodes, (node) => (node.class_type ?? "").includes("RandomNoise"));
    const seed = seedNode
        ? nodeInputs(seedNode).seed
        : randomNode ? resolveScalar(nodeInputs(randomNode).noise_seed, nodes) : undefined;

    const schedulerNode = firstNode(nodes, (node) => /Scheduler/.test(node.class_type ?? ""));
    const samplerNode = firstNode(nodes, (node) => (node.class_type ?? "").includes("KSamplerSelect"));
    const kSamplerNode = firstNode(nodes, (node) => (node.class_type ?? "").includes("KSampler") && !(node.class_type ?? "").includes("Select"));
    const guiderNode = firstNode(nodes, (node) => (node.class_type ?? "").includes("BasicGuider"));
    const unetNode = firstNode(nodes, (node) => /UNETLoader|CheckpointLoader/.test(node.class_type ?? ""));
    const clipNode = firstNode(nodes, (node) => (node.class_type ?? "").includes("CLIPLoader"));
    const vaeNode = firstNode(nodes, (node) => (node.class_type ?? "").includes("VAELoader"));
    const clipEncoders = Object.values(nodes).filter((node) => (node.class_type ?? "").includes("CLIPTextEncode"));
    const hasNegative = clipEncoders.some((node) => /negative/i.test(String(nodeInputs(node).title ?? nodeInputs(node).type ?? "")));
    const autoPrompt = Object.values(nodes).some((node) => (node.class_type ?? "").includes("Ideogram46MagicPrompt"));

    const params: Record<string, Value> = {
        "Seed": typeof seed === "number" ? seed : null,
        "Steps": typeof nodeInputs(schedulerNode ?? {}).steps === "number"
            ? nodeInputs(schedulerNode ?? {}).steps
            : typeof nodeInputs(kSamplerNode ?? {}).steps === "number" ? nodeInputs(kSamplerNode ?? {}).steps : null,
        "Sampler": typeof nodeInputs(samplerNode ?? {}).sampler_name === "string"
            ? nodeInputs(samplerNode ?? {}).sampler_name
            : typeof nodeInputs(kSamplerNode ?? {}).sampler_name === "string" ? nodeInputs(kSamplerNode ?? {}).sampler_name : null,
        "Scheduler": schedulerNode?.class_type ?? null,
        "CFG": typeof nodeInputs(kSamplerNode ?? {}).cfg === "number"
            ? nodeInputs(kSamplerNode ?? {}).cfg
            : guiderNode ? say("Not used (BasicGuider)") : null,
    };

    const models: string[] = [];
    const unetInputs = nodeInputs(unetNode ?? {});
    const clipInputs = nodeInputs(clipNode ?? {});
    const vaeInputs = nodeInputs(vaeNode ?? {});
    const unetName = unetInputs.unet_name ?? unetInputs.ckpt_name ?? unetInputs.model_name;
    if (typeof unetName === "string") models.push(`UNET / Checkpoint: ${unetName}`);
    if (typeof clipInputs.clip_name === "string") models.push(`CLIP: ${clipInputs.clip_name}`);
    if (typeof vaeInputs.vae_name === "string") models.push(`VAE: ${vaeInputs.vae_name}`);

    return {
        prompt,
        params,
        models,
        loras: extractLoras(nodes),
        hasNegative,
        autoPrompt,
        hasWorkflow: Boolean(metadata.workflow),
        workflow: metadata.workflow,
        nodeCount: Object.keys(nodes).length,
    };
}

export default plugin({
    previews: {
        async comfyui({ item, copy }) {
            let metadata: Metadata;
            try {
                const bytes = await item.bytes();
                metadata = parsePngMetadata(bytes);
            } catch (error) {
                return ui.page(
                    "ComfyUI Prompt",
                    ui.picture(item.picture().fit(1400), item.name),
                    ui.note(error instanceof Error ? error.message : say("This PNG couldn't be read."), "bad"),
                );
            }

            const data = extractMetadata(metadata);
            const picture = ui.picture(item.picture().fit(900, 900), item.name);
            const details: Array<ReturnType<typeof ui.text> | ReturnType<typeof ui.note> | ReturnType<typeof ui.facts> | ReturnType<typeof ui.code> | ReturnType<typeof ui.button> | ReturnType<typeof ui.plain>> = [];
            const workflowBlocks: Array<ReturnType<typeof ui.text> | ReturnType<typeof ui.note> | ReturnType<typeof ui.code> | ReturnType<typeof ui.button>> = [];

            details.push(ui.text(`## ${item.name}`));

            if (!metadata.prompt && !metadata.workflow) {
                details.push(ui.note(say("This PNG has no ComfyUI metadata (prompt or workflow)."), "warn"));
                details.push(ui.text(`*${say("The picture is on the left. There is no metadata in this file.")}*`));
                return ui.page("ComfyUI Prompt", ui.columns([picture], details));
            }

            if (metadata.prompt) {
                details.push(ui.text("### Positive Prompt"));
                details.push(data.prompt
                    ? ui.plain(data.prompt)
                    : ui.note(say("The prompt's text couldn't be found in the graph."), "warn"));
                if (data.prompt) details.push(ui.button(say("Copy positive prompt"), () => copy(data.prompt), { icon: "copy" }));

                details.push(ui.text("### Negative Prompt"));
                details.push(ui.note(
                    data.hasNegative
                        ? say("A text node looks like a negative prompt. Check what it is for.")
                        : say("There is no separate negative prompt in the graph."),
                    "info",
                ));

                details.push(ui.text(`### ${say("Generation parameters")}`));
                details.push(ui.facts(data.params));
                details.push(ui.button(
                    say("Copy parameters"),
                    () => copy(Object.entries(data.params).map(([key, value]) => `${key}: ${value ?? say("Not set")}`).join("\n")),
                    { icon: "copy" },
                ));

                details.push(ui.text(`### ${say("Models")}`));
                details.push(data.models.length
                    ? ui.code(data.models.join("\n"))
                    : ui.note(say("No model loaders were found."), "info"));

                if (data.loras.length) {
                    details.push(ui.text("### LoRA"));
                    details.push(ui.code(data.loras.join("\n")));
                }

                if (data.autoPrompt) {
                    details.push(ui.note(
                        say("This workflow uses Ideogram46MagicPrompt. The text that it generated isn't saved in the prompt block, so this is the original text from the graph."),
                        "info",
                    ));
                }
            }

            if (metadata.workflow) {
                const workflowText = JSON.stringify(metadata.workflow, null, 2);
                workflowBlocks.push(ui.text("## Workflow"));
                workflowBlocks.push(ui.note(say("Workflow JSON found: {n} characters.", { n: workflowText.length }), "good"));
                workflowBlocks.push(ui.button(say("Copy workflow JSON"), () => copy(workflowText), { icon: "copy" }));
                workflowBlocks.push(ui.code(workflowText, "json"));
            }

            details.push(ui.text(`*${say("{n} nodes in the prompt graph · processed on this PC", { n: data.nodeCount })}*`));

            return ui.page(
                "ComfyUI Prompt",
                ui.columns([picture], details),
                ...workflowBlocks,
            );
        },
    },
});
