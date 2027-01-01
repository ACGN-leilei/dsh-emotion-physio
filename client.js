// dsh-emotion-physio 设置页
// DSH 0.2.1-rc.2 中 ConfigFormController 的 decode 可能因 schema 信封不匹配而
// 停在 loading；这里订阅 configForms.describe() 的原始 mirror 读取值，写入仍走
// ConfigForm.mutate(ops, expectedRevision)，保留 revision 冲突守卫。
window.__ModuleLoader__.load({
  id: "dsh-emotion-physio",
  factory(require) {
    const React = require("react");
    const h = React.createElement;

    const NS = "dsh-emotion-physio";
    const SECTION_ID = "emotion-physio";

    const ui = {
      card: {
        display: "flex",
        flexDirection: "column",
        gap: 16,
        width: "100%",
        maxWidth: 640,
        padding: "4px 2px 28px",
        color: "var(--dsw-alias-label-primary, #edf2ff)",
        fontSize: 13,
        lineHeight: 1.6,
      },
      header: { display: "flex", flexDirection: "column", gap: 6 },
      title: { fontSize: 18, fontWeight: 700, letterSpacing: 0.2 },
      desc: {
        color: "var(--dsw-alias-label-secondary, rgba(232,238,252,0.68))",
        fontSize: 12,
      },
      group: {
        display: "flex",
        flexDirection: "column",
        gap: 12,
        padding: "14px 16px",
        border: "1px solid var(--dsw-alias-border-secondary, rgba(255,255,255,0.10))",
        borderRadius: 12,
        background: "var(--dsw-alias-bg-secondary, rgba(255,255,255,0.045))",
      },
      groupTitle: { fontWeight: 700, fontSize: 13 },
      row: {
        display: "grid",
        gridTemplateColumns: "minmax(150px, 1fr) 190px",
        alignItems: "center",
        gap: 14,
      },
      label: { display: "flex", flexDirection: "column", gap: 2 },
      hint: {
        color: "var(--dsw-alias-label-tertiary, rgba(232,238,252,0.48))",
        fontSize: 11,
      },
      control: {
        width: "100%",
        height: 32,
        boxSizing: "border-box",
        padding: "0 10px",
        borderRadius: 8,
        border: "1px solid var(--dsw-alias-border-secondary, rgba(255,255,255,0.14))",
        background: "var(--dsw-alias-bg-input, rgba(0,0,0,0.22))",
        color: "inherit",
        colorScheme: "dark",
        outline: "none",
      },
      checkboxRow: { display: "flex", alignItems: "center", gap: 9, minHeight: 32 },
      checkbox: { width: 16, height: 16, accentColor: "#7aa2ff" },
      actions: { display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" },
      primaryButton: {
        height: 34,
        padding: "0 18px",
        borderRadius: 9,
        border: "1px solid rgba(122,162,255,0.55)",
        background: "linear-gradient(180deg, rgba(122,162,255,0.34), rgba(86,124,235,0.28))",
        color: "#f4f7ff",
        fontWeight: 700,
        cursor: "pointer",
      },
      secondaryButton: {
        height: 34,
        padding: "0 14px",
        borderRadius: 9,
        border: "1px solid var(--dsw-alias-border-secondary, rgba(255,255,255,0.14))",
        background: "rgba(255,255,255,0.06)",
        color: "inherit",
        cursor: "pointer",
      },
      message: { fontSize: 12 },
      ok: { color: "#8ee6b4" },
      error: { color: "#ff9a9a" },
      mutedBox: {
        padding: "14px 16px",
        borderRadius: 12,
        border: "1px dashed rgba(255,255,255,0.16)",
        color: "var(--dsw-alias-label-secondary, rgba(232,238,252,0.70))",
        background: "rgba(255,255,255,0.035)",
      },
      details: {
        fontSize: 11,
        color: "var(--dsw-alias-label-tertiary, rgba(232,238,252,0.48))",
      },
      code: { padding: "1px 5px", borderRadius: 5, background: "rgba(0,0,0,0.24)" },
    };

    function extractDraft(value) {
      return {
        restBaseHR: value?.physio?.restBaseHR ?? 62,
        decayTauSec: value?.emotion?.decayTauSec ?? 1800,
        menstrualEnabled: Boolean(value?.menstrual?.enabled),
        startDate: value?.menstrual?.startDate ?? "",
        cycleLength: value?.menstrual?.cycleLength ?? 28,
      };
    }

    function findNamespace(view) {
      const namespaces = Array.isArray(view?.namespaces) ? view.namespaces : [];
      const exact = namespaces.find((item) => item?.ns === NS);
      if (exact) return { ns: NS, entry: exact };

      const fuzzy = namespaces.find((item) => {
        const ns = String(item?.ns || "");
        return ns.includes("emotion-physio") || ns.includes("emotion");
      });
      if (fuzzy) return { ns: fuzzy.ns, entry: fuzzy };
      return { ns: NS, entry: null };
    }

    function Field(label, hint, children) {
      return h(
        "label",
        { style: ui.row },
        h("span", { style: ui.label }, h("span", null, label), hint ? h("span", { style: ui.hint }, hint) : null),
        children
      );
    }

    // 插槽组件拿到的 ctx 不一定能再次解析 Cordis 服务；必须在插件 apply 顶层注入。
    const hostBridge = { forms: null, mirror: null, view: null, failure: null };

    function syncBridgeView() {
      try {
        const snapshot = hostBridge.mirror?.getSnapshot?.();
        hostBridge.view = snapshot?.view || null;
        hostBridge.failure = snapshot?.failure || null;
      } catch (e) {
        hostBridge.failure = e?.message || String(e);
      }
    }

    function attachConfigForms(forms) {
      if (!forms || typeof forms.get !== "function") return false;
      hostBridge.forms = forms;
      try {
        // 触发该 namespace 的共享 mirror 首次加载；解码失败不影响原始 mirror。
        forms.get(NS);
      } catch {}
      if (typeof forms.describe === "function") {
        hostBridge.mirror = forms.describe();
        syncBridgeView();
        try {
          hostBridge.mirror?.subscribe?.(syncBridgeView);
        } catch {}
      }
      return true;
    }

    function EmotionPhysioSection(ctx) {
      const formsRef = React.useRef(null);
      const [loading, setLoading] = React.useState(true);
      const [saving, setSaving] = React.useState(false);
      const [error, setError] = React.useState(null);
      const [writable, setWritable] = React.useState(false);
      const [namespace, setNamespace] = React.useState(NS);
      const [revision, setRevision] = React.useState(undefined);
      const [draft, setDraft] = React.useState(null);
      const [message, setMessage] = React.useState(null);

      const applyView = React.useCallback((view) => {
        const { ns, entry } = findNamespace(view);
        setNamespace(ns);
        setWritable(view?.writable === true);
        if (!entry) {
          setError(`Host 配置中尚未出现命名空间 ${NS}。请确认插件 Host 已启用并完成加载。`);
          setDraft(null);
          setRevision(undefined);
          return;
        }
        setError(null);
        setRevision(entry.revision);
        setDraft((current) => current ?? extractDraft(entry.value));
      }, []);

      React.useEffect(() => {
        let alive = true;
        let timer = null;
        let unsubscribe = null;
        let attempts = 0;

        const sync = () => {
          if (!alive) return;
          if (!hostBridge.forms && ctx.configForms) {
            attachConfigForms(ctx.configForms);
            formsRef.current = hostBridge.forms;
          }
          syncBridgeView();
          if (hostBridge.view) {
            applyView(hostBridge.view);
            setLoading(false);
          } else if (hostBridge.failure) {
            setError(`读取配置失败：${hostBridge.failure}`);
            setLoading(false);
          }
        };

        const bind = (forms) => {
          if (!alive || !attachConfigForms(forms)) return false;
          formsRef.current = hostBridge.forms;
          sync();
          return true;
        };

        if (!bind(hostBridge.forms || ctx.configForms)) {
          timer = setInterval(() => {
            if (!alive) return clearInterval(timer);
            attempts += 1;
            if (bind(hostBridge.forms || ctx.configForms)) {
              clearInterval(timer);
              return;
            }
            if (attempts > 60) {
              clearInterval(timer);
              setError("当前 DSH 客户端未提供 configForms 设置服务。");
              setLoading(false);
            }
          }, 500);
        } else if (hostBridge.mirror?.subscribe) {
          unsubscribe = hostBridge.mirror.subscribe(sync);
        }

        // mirror 首次 describe 是异步的；订阅之外再做低频同步兜底。
        const viewTimer = setInterval(sync, 700);

        return () => {
          alive = false;
          clearInterval(timer);
          clearInterval(viewTimer);
          try {
            unsubscribe?.();
          } catch {}
        };
      }, [ctx, applyView]);

      const reload = React.useCallback(() => {
        const forms = formsRef.current;
        const mirror = forms && typeof forms.describe === "function" ? forms.describe() : null;
        const view = mirror?.getSnapshot?.()?.view;
        if (view) applyView(view);
      }, [applyView]);

      const edit = (patch) => {
        setMessage(null);
        setDraft((current) => ({ ...(current || {}), ...patch }));
      };

      const resetDraft = () => {
        const forms = formsRef.current;
        const view = forms?.describe?.()?.getSnapshot?.()?.view;
        const { entry } = findNamespace(view);
        if (entry?.value) setDraft(extractDraft(entry.value));
        setMessage(null);
      };

      const commit = async () => {
        if (!draft || !formsRef.current || saving) return;
        if (writable !== true || revision === undefined) {
          setMessage({ kind: "error", text: "当前配置只读或 revision 尚未同步，暂时不能保存。" });
          return;
        }

        const hr = Number(draft.restBaseHR);
        const decay = Number(draft.decayTauSec);
        const cycle = Number(draft.cycleLength);
        const startDate = String(draft.startDate || "").trim();

        if (!Number.isInteger(hr) || hr < 30 || hr > 140) {
          setMessage({ kind: "error", text: "静息心率需为 30–140 之间的整数。" });
          return;
        }
        if (!Number.isFinite(decay) || decay < 60 || decay > 86400 || Math.round(decay / 60) * 60 !== decay) {
          setMessage({ kind: "error", text: "情绪衰减时间需为 60–86400 秒之间的 60 秒整数倍。" });
          return;
        }
        if (!Number.isInteger(cycle) || cycle < 20 || cycle > 40) {
          setMessage({ kind: "error", text: "周期长度需为 20–40 天之间的整数。" });
          return;
        }
        if (draft.menstrualEnabled && !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
          setMessage({ kind: "error", text: "启用周期模拟时必须选择周期起始日期。" });
          return;
        }

        const ops = [
          { op: "set", path: ["physio", "restBaseHR"], value: hr },
          { op: "set", path: ["emotion", "decayTauSec"], value: decay },
          { op: "set", path: ["menstrual", "enabled"], value: Boolean(draft.menstrualEnabled) },
          { op: "set", path: ["menstrual", "cycleLength"], value: cycle },
          {
            op: "set",
            path: ["menstrual", "startDate"],
            value: draft.menstrualEnabled || startDate ? startDate || "" : "",
          },
        ];

        setSaving(true);
        setMessage(null);
        try {
          const form = formsRef.current.get(namespace);
          if (!form || typeof form.mutate !== "function") {
            throw new Error("配置写入句柄不可用");
          }
          const accepted = await form.mutate(ops, revision);
          if (!accepted) {
            resetDraft();
            throw new Error("Host 拒绝写入或配置 revision 已变化");
          }
          reload();
          setMessage({
            kind: "ok",
            text: "已保存。若当前会话未热加载新配置，重启 DSH 后会完全按新参数演化。",
          });
        } catch (e) {
          resetDraft();
          setMessage({ kind: "error", text: `保存失败：${e?.message || String(e)}` });
        } finally {
          setSaving(false);
        }
      };

      if (loading && !draft) {
        return h(
          "div",
          { style: ui.card },
          h("div", { style: ui.title }, "情绪生理"),
          h("div", { style: ui.mutedBox }, "正在读取 DSH 配置…")
        );
      }

      if (error && !draft) {
        return h(
          "div",
          { style: ui.card },
          h("div", { style: ui.title }, "情绪生理"),
          h("div", { style: ui.mutedBox }, error),
          h(
            "button",
            { type: "button", style: ui.secondaryButton, onClick: reload },
            "重新读取"
          )
        );
      }

      if (!draft) return null;
      const inputDisabled = writable !== true || saving;

      return h(
        "div",
        { style: ui.card },
        h(
          "div",
          { style: ui.header },
          h("div", { style: ui.title }, "情绪生理状态"),
          h("div", { style: ui.desc }, "调整小鲸鱼的基础生理参数、情绪衰减和月经周期模拟；写入 DSH profile 配置。")
        ),

        error ? h("div", { style: { ...ui.message, ...ui.error } }, error) : null,

        h(
          "section",
          { style: ui.group },
          h("div", { style: ui.groupTitle }, "基础生理"),
          Field(
            "静息基础心率",
            "范围 30–140 bpm；用于心率与压力调制。",
            h("input", {
              type: "number",
              min: 30,
              max: 140,
              step: 1,
              style: ui.control,
              disabled: inputDisabled,
              value: draft.restBaseHR,
              onChange: (event) => edit({ restBaseHR: event.target.value }),
            })
          )
        ),

        h(
          "section",
          { style: ui.group },
          h("div", { style: ui.groupTitle }, "情绪模型"),
          Field(
            "情绪衰减时间常数",
            "单位秒；越大，情绪残留越久。建议 1800 秒。",
            h("input", {
              type: "number",
              min: 60,
              max: 86400,
              step: 60,
              style: ui.control,
              disabled: inputDisabled,
              value: draft.decayTauSec,
              onChange: (event) => edit({ decayTauSec: event.target.value }),
            })
          )
        ),

        h(
          "section",
          { style: ui.group },
          h("div", { style: ui.groupTitle }, "月经周期"),
          h(
            "div",
            { style: ui.checkboxRow },
            h("input", {
              id: "dsh-emotion-menstrual-enabled",
              type: "checkbox",
              style: ui.checkbox,
              checked: draft.menstrualEnabled,
              disabled: inputDisabled,
              onChange: (event) => edit({ menstrualEnabled: event.target.checked }),
            }),
            h("label", { htmlFor: "dsh-emotion-menstrual-enabled" }, "启用周期模拟")
          ),
          Field(
            "周期起始日期",
            draft.menstrualEnabled ? "启用后按该日期计算周期阶段。" : "关闭时日期会保留，但不参与状态演化。",
            h("input", {
              type: "date",
              style: ui.control,
              disabled: inputDisabled || !draft.menstrualEnabled,
              value: draft.startDate || "",
              onChange: (event) => edit({ startDate: event.target.value }),
            })
          ),
          Field(
            "周期长度",
            "范围 20–40 天，默认 28 天。",
            h("input", {
              type: "number",
              min: 20,
              max: 40,
              step: 1,
              style: ui.control,
              disabled: inputDisabled,
              value: draft.cycleLength,
              onChange: (event) => edit({ cycleLength: event.target.value }),
            })
          )
        ),

        h(
          "div",
          { style: ui.actions },
          h(
            "button",
            { type: "button", style: ui.primaryButton, disabled: inputDisabled, onClick: commit },
            saving ? "保存中…" : "保存设置"
          ),
          h(
            "button",
            { type: "button", style: ui.secondaryButton, disabled: saving, onClick: resetDraft },
            "放弃修改"
          ),
          message
            ? h(
                "span",
                { style: { ...ui.message, ...(message.kind === "ok" ? ui.ok : ui.error) } },
                message.text
              )
            : null
        ),

        h(
          "div",
          { style: ui.details },
          "配置命名空间：",
          h("code", { style: ui.code }, namespace),
          "；实时状态由 Host 保存在插件目录 ",
          h("code", { style: ui.code }, "lib/persona-state.json"),
          "。"
        )
      );
    }

    return {
      name: "dsh-emotion-physio-client",
      inject: ["slots"],
      apply(ctx) {
        try {
          ctx.inject?.(["configForms"], (serviceCtx) => {
            attachConfigForms(serviceCtx.configForms || ctx.configForms);
          });
        } catch (error) {
          console.error("[dsh-emotion-physio] configForms injection failed:", error);
        }

        try {
          ctx.slots.inject("settings.section", () => {
            try {
              const existing =
                typeof ctx.slots.entries === "function"
                  ? ctx.slots.entries("settings.section").some((entry) => entry?.options?.id === SECTION_ID)
                  : false;
              if (existing) return null;
            } catch {
              // 去重查询失败不应阻塞注册。
            }

            return ctx.slots.register(
              {
                name: "settings.section",
                id: SECTION_ID,
                order: 22,
                label: () => "情绪生理",
              },
              function EmotionPhysioSettingsRoute() {
                return h(EmotionPhysioSection, { ctx });
              }
            );
          });
        } catch (error) {
          console.error("[dsh-emotion-physio] settings section registration failed:", error);
        }
      },
    };
  },
});
