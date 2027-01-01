#!/usr/bin/env node
/**
 * 聊天桥 — 把 emotion-physio 接进对话。
 *   node chat.mjs "<用户消息>"             分析消息 → 实时推进状态 → 输出语气指令 (JSON)
 *   node chat.mjs --reply "<助手回复>"      回写回复的情感影响 → 输出最新状态 (JSON)
 *   node chat.mjs --reset                  清空持久化状态
 * 状态持久化在 persona-state.json；设置走 settings.json（ui/physio/emotion/menstrual）。
 * 两次调用之间按墙钟自动推进（含昼夜节律）。
 * 作为库使用：import { analyzeText, buildDirective } from './chat.mjs'（不触发 CLI）。
 */
import { readFileSync, writeFileSync, existsSync, unlinkSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { PersonaState } from './persona.mjs';

const DIR = dirname(fileURLToPath(import.meta.url));
const STATE_FILE = join(DIR, 'persona-state.json');
const SETTINGS_FILE = join(DIR, 'settings.json');

/** 中英文关键词 → 事件映射（每条消息最多取 3 个事件）。 */
export const KEYWORD_RULES = [
  { re: /真棒|厉害|不错|谢谢|感谢|好评|nice|awesome|good job/i, event: 'praise' },
  { re: /危险|小心|害怕|慌了|怕了/, event: 'threat' },
  { re: /出错|错了|失败|bug|报错|挂了/, event: 'error' },
  { re: /竟然|突然|意外|没想到|惊喜/, event: 'novelty' },
  { re: /难过|失落|sad|没了|丢了|失恋/, event: 'loss' },
  { re: /讨厌|恶心|垃圾|烦死/, event: 'insult' },
  { re: /生气|气死|挑衅|吵架/, event: 'provocation' },
  { re: /目标|计划|打算|准备|安排/, event: 'goal' },
  { re: /截止|赶工|加班|deadline|ddl/i, event: 'deadline' },
  { re: /咖啡|coffee/i, event: 'caffeine' },
  { re: /休息|摸鱼|下班|放假/, event: 'rest' },
  { re: /吃饭|外卖|meal/i, event: 'meal' },
  { re: /睡觉|睡了|失眠/, event: 'sleep' },
  { re: /痛经|肚子疼|肚子痛|生理期|大姨妈|PMS|cramp/i, event: 'cramp' },
];

export function analyzeText(text) {
  const events = [];
  for (const rule of KEYWORD_RULES) {
    if (rule.re.test(text)) events.push(rule.event);
    if (events.length >= 3) break;
  }
  return events;
}

export function buildDirective(ps) {
  const dom = ps.emotion.getDominant(ps.physio.modulation());
  const p = ps.physio.snapshot();
  const notes = [];
  if (p.stress > 0.6) notes.push('压力高：节奏稳、句子短');
  if (p.fatigue > 0.6) notes.push('疲劳：低能量、语速慢');
  if (p.energy < 0.4) notes.push('精力低：回复从简');
  let cycle = null;
  try {
    const cyc = ps.menstrual ? ps.menstrual.status() : null;
    if (cyc && cyc.active) {
      cycle = { day: cyc.day, cycleLength: cyc.cycleLength, phase: cyc.phase, phaseLabel: cyc.phaseLabel, estrogen: cyc.estrogen, progesterone: cyc.progesterone };
      if (cyc.phase === 'menstrual') notes.push('月经期：能量偏低、语气更柔和');
      else if (cyc.phase === 'ovulatory') notes.push('排卵期：精力峰值');
      else if (cyc.phase === 'luteal' && cyc.day > cyc.cycleLength - 5) notes.push('黄体期晚：情绪敏感、易疲');
      if (cyc.symptom && cyc.symptomChance > 0) notes.push('可能症状：' + cyc.symptom + '（' + Math.round(cyc.symptomChance * 100) + '%）');
    }
  } catch { /* 周期模块失败不影响主指令 */ }
  return {
    emotion: dom,
    physio: p,
    cycle,
    tone: dom.family ? `${dom.hint}；可加表情 ${dom.emoji}` : '中性语气',
    notes,
  };
}

function loadSettings() {
  try { return JSON.parse(readFileSync(SETTINGS_FILE, 'utf8')); } catch { return {}; }
}
function personaOpts(cfg) { return { physio: cfg.physio ?? {}, emotion: cfg.emotion ?? {}, menstrual: cfg.menstrual ?? {} }; }
function loadState() {
  const cfg = loadSettings();
  if (!existsSync(STATE_FILE)) return new PersonaState(personaOpts(cfg));
  try { return PersonaState.fromJSON(JSON.parse(readFileSync(STATE_FILE, 'utf8')), personaOpts(cfg)); }
  catch { return new PersonaState(personaOpts(cfg)); }
}
function saveState(ps) { writeFileSync(STATE_FILE, JSON.stringify(ps.toJSON(), null, 2), 'utf8'); }
function feedEvents(ps, events) {
  const fed = [];
  for (const ev of events) {
    ps.feed(ev, ev === 'caffeine' ? { mg: 100 } : ev === 'sleep' ? { hours: 7 } : {});
    fed.push(ev);
  }
  return fed;
}

// ---- CLI（仅在直接运行时执行） ----
const isMain = process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('chat.mjs');
if (isMain) {
  const argv = process.argv.slice(2);
  if (argv[0] === '--reset') {
    if (existsSync(STATE_FILE)) unlinkSync(STATE_FILE);
    console.log(JSON.stringify({ ok: true, reset: true }));
  } else if (argv[0] === '--config') {
    console.log(JSON.stringify(loadSettings(), null, 2));
  } else if (argv[0] === '--reply') {
    const ps = loadState();
    ps.tickRealtime();
    const fed = feedEvents(ps, analyzeText(argv[1] ?? ''));
    saveState(ps);
    console.log(JSON.stringify({ fed, ...buildDirective(ps) }, null, 2));
  } else if (argv.length > 0 && argv[0].startsWith('--')) {
    console.log(JSON.stringify({ ok: false, error: 'unknown flag ' + argv[0] }));
  } else if (argv.length > 0) {
    const ps = loadState();
    ps.tickRealtime();
    const fed = feedEvents(ps, analyzeText(argv[0]));
    saveState(ps);
    console.log(JSON.stringify({ fed, ...buildDirective(ps) }, null, 2));
  } else {
    console.log('usage: node chat.mjs "<用户消息>" | --reply "<助手回复>" | --reset | --config');
  }
}