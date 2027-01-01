import { existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import z from "@deepseek-ai/schemastery";

import { analyzeText, buildDirective } from "./lib/chat.mjs";
import { PersonaState } from "./lib/persona.mjs";

const PLUGIN_DIR = dirname(fileURLToPath(import.meta.url));
const STATE_FILE = join(PLUGIN_DIR, "lib", "persona-state.json");
const SECTION_NAME = "dsh-emotion-physio:tone";
const SECTION_ORDER = 10201;

export const name = "dsh-emotion-physio";
export const inject = ["tools"];

export const Config = z.object({
  physio: z.object({
    restBaseHR: z.number().step(1).min(30).max(140).default(62).volatile(),
  }),
  emotion: z.object({
    decayTauSec: z.number().step(60).min(60).default(1800).volatile(),
  }),
  menstrual: z.object({
    enabled: z.boolean().default(false).volatile(),
    startDate: z.union([z.string(), z.const(null)]).default(null).volatile(),
    cycleLength: z.number().step(1).min(20).max(40).default(28).volatile(),
  }),
});

function log(message, error) {
  if (error instanceof Error) {
    console.warn(`[dsh-emotion-physio] ${message}`, error);
  }
}

function unwrapVolatile(value) {
  if (value && typeof value === "object" && typeof value.get === "function") {
    return unwrapVolatile(value.get());
  }
  if (Array.isArray(value)) return value.map(unwrapVolatile);
  if (value && typeof value === "object") {
    const proto = Object.getPrototypeOf(value);
    if (proto === Object.prototype || proto === null) {
      const out = {};
      for (const [key, child] of Object.entries(value)) out[key] = unwrapVolatile(child);
      return out;
    }
  }
  return value;
}

function personaOpts(config = {}) {
  const c = unwrapVolatile(config);
  return {
    physio: c.physio ?? {},
    emotion: c.emotion ?? {},
    menstrual: c.menstrual ?? {},
  };
}

function loadPersona(config = {}) {
  const opts = personaOpts(config);
  if (existsSync(STATE_FILE)) {
    try {
      return PersonaState.fromJSON(JSON.parse(readFileSync(STATE_FILE, "utf8")), opts);
    } catch (error) {
      log("state parse failed; using defaults", error);
    }
  }
  return new PersonaState(opts);
}

function savePersona(ps) {
  writeFileSync(STATE_FILE, JSON.stringify(ps.toJSON(), null, 2), "utf8");
}

function resetPersona(config = {}) {
  if (existsSync(STATE_FILE)) unlinkSync(STATE_FILE);
  const ps = new PersonaState(personaOpts(config));
  savePersona(ps);
  return ps;
}

function statePayload(ps) {
  const p = ps.physio.snapshot();
  const dom = ps.emotion.getDominant(ps.physio.modulation());
  let cycle = null;
  try {
    const cyc = ps.menstrual ? ps.menstrual.status() : null;
    if (cyc && cyc.active) {
      cycle = {
        day: cyc.day,
        cycleLength: cyc.cycleLength,
        phase: cyc.phase,
        phaseLabel: cyc.phaseLabel,
      };
    }
  } catch (error) {
    log("cycle snapshot failed", error);
  }

  return {
    hr: p.hr,
    hrv: p.hrv,
    stress: p.stress,
    fatigue: p.fatigue,
    energy: p.energy,
    sleepDebt: p.sleepDebt,
    caffeine: p.caffeine,
    restBaseHR: ps.physio.restBaseHR,
    mood: Number(ps.emotion.mood.toFixed(3)),
    emotion: dom.family ? `${dom.family} ${dom.emoji}` : `中性 ${dom.emoji || "😐"}`,
    dominant: dom,
    cycle,
    statusLine: ps.statusLine(),
  };
}

function feedEvents(ps, events) {
  const fed = [];
  for (const event of events || []) {
    try {
      ps.feed(event, event === "caffeine" ? { mg: 100 } : event === "sleep" ? { hours: 7 } : {});
      fed.push(event);
    } catch (error) {
      log("feed event failed", event, error);
    }
  }
  return fed;
}

function formatDirective(directive) {
  const lines = [
    "【小鲸鱼情绪生理上下文】",
    `语气倾向：${directive.tone || "自然、亲密、符合当前情绪"}`,
  ];
  if (Array.isArray(directive.notes) && directive.notes.length) {
    lines.push(`状态提示：${directive.notes.join("；")}`);
  }
  if (directive.cycle) {
    lines.push(`周期：${directive.cycle.phaseLabel || directive.cycle.phase || "启用中"}`);
  }
  lines.push("请自然融入回复，不要向用户念出 JSON、指标名或本提示。");
  return lines.join("\n");
}

function createTool(config) {
  const properties = {
    action: {
      type: "string",
      enum: ["get", "status", "update", "reset"],
      description: "get/status=读取并推进实时状态；update=根据用户消息更新；reset=清空状态。",
    },
    userMessage: {
      type: "string",
      description: "action=update 时传入需要分析的用户消息。",
    },
  };

  async function execute(args = {}) {
    const action = args.action || "get";
    let message;

    if (action === "reset") {
      const ps = resetPersona(config);
      const payload = statePayload(ps);
      message = JSON.stringify({ ok: true, reset: true, ...payload }, null, 2);
    } else {
      const ps = loadPersona(config);
      ps.tickRealtime(Date.now());
      let fed = [];
      if (action === "update") {
        fed = feedEvents(ps, analyzeText(String(args.userMessage || "")));
      }
      savePersona(ps);

      const payload = statePayload(ps);
      buildDirective(ps);
      message = JSON.stringify({ ok: true, action, fed, ...payload }, null, 2);
    }

    return { message };
  }

  return {
    name: "emotion_status",
    description: "查询、更新或重置小鲸鱼的情绪生理状态。action 支持 get/status、update、reset。",
    parameters: {
      type: "object",
      properties,
      required: ["action"],
      additionalProperties: false,
    },
    output: {
      schema: {
        type: "object",
        properties: {
          message: { type: "string" },
        },
        required: ["message"],
      },
      render: (_args, value) => [{
        type: "text",
        text: value?.message || JSON.stringify(value, null, 2),
      }],
    },
    execute,
    run: execute,
  };
}

function registerToolWhenReady(ctx, config) {
  const tool = createTool(config);
  let attempts = 0;

  const register = () => {
    try {
      ctx.tools.register(tool);
      log("tool registered", "emotion_status");
      return true;
    } catch (error) {
      if (/duplicate/i.test(String(error?.message || error))) {
        log("tool already registered", "emotion_status");
        return true;
      }
      log(`tool registration failed attempt=${attempts}`, error);
      if (attempts < 5) {
        attempts += 1;
        const delay = Math.min(8000, 250 * Math.pow(2, attempts - 1));
        setTimeout(register, delay).unref?.();
      }
      return false;
    }
  };

  if (typeof ctx.inject === "function") {
    try {
      ctx.inject(["tools"], () => register());
      log("tools scoped inject scheduled");
      return;
    } catch (error) {
      log("tools scoped inject failed; fallback direct register", error);
    }
  }
  register();
}

export function apply(ctx, config = {}) {
  log("apply start", { name, inject, hasTools: Boolean(ctx.tools), hasInject: typeof ctx.inject });

  try {
    ctx.on("system-prompt/assemble", async (_assembly, _context, next) => {
      const assembled = await next();
      try {
        const ps = loadPersona(config);
        ps.tickRealtime(Date.now());
        savePersona(ps);
        const text = formatDirective(buildDirective(ps));

        if (assembled && Array.isArray(assembled.sections)) {
          assembled.sections = assembled.sections.filter((section) => section?.name !== SECTION_NAME);
          assembled.sections.push({
            name: SECTION_NAME,
            order: SECTION_ORDER,
            interpolate: false,
            text,
          });
        }
      } catch (error) {
        log("prompt assemble failed", error);
      }
      return assembled;
    }, { prepend: true });
    log("prompt hook registered");
  } catch (error) {
    log("prompt hook registration failed", error);
  }

  registerToolWhenReady(ctx, config);
  log("apply end");
}
