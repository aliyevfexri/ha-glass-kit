/*
 * kit-chat-card: a glass chat page for Home Assistant's Assist (any conversation agent).
 * Part of HA Glass Kit (MIT). No dependencies, no build step, no network access of its own:
 * it talks only to Home Assistant over the frontend's own websocket, as the signed-in user.
 *
 * Install: copy to /config/www/kit/kit-chat-card.js, add the resource
 *   /local/kit/kit-chat-card.js?v=1  (JavaScript module)
 * then use it in a panel view:
 *   type: custom:kit-chat-card
 *   pipeline_id: 01abc...        # optional, an Assist pipeline id (default: the preferred pipeline)
 *   agent_id: conversation.x     # optional, a conversation agent instead of a pipeline (no streaming)
 *   title: AI
 *   subtitle: Local model
 *   placeholder: Ask anything
 *   suggestions: ["What is the weather?", "Turn on the kitchen lights"]
 *
 * With a pipeline the reply streams in (assist_pipeline/run, intent stage only, so the pipeline's
 * "prefer local intents" and device control apply exactly as in HA's own Assist dialog).
 * The conversation id is kept across turns and the transcript survives page changes
 * (sessionStorage, per user and per pipeline/agent). "New chat" starts over.
 *
 * Plain ES2017 on purpose (no ?. or ??), so older Safari keeps working.
 */
(function () {
  "use strict";

  var VERSION = "0.1.0";
  var STORE_PREFIX = "kit-chat:";
  var STORE_MAX_AGE_MS = 6 * 60 * 60 * 1000; // forget a transcript after 6 h without use
  var MAX_MESSAGES = 60;

  function esc(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // Remove model reasoning blocks if a thinking model leaks them into the reply.
  function stripThink(s) {
    s = String(s || "").replace(/<think>[\s\S]*?<\/think>/g, "");
    var open = s.indexOf("<think>");
    if (open !== -1) s = s.slice(0, open);
    return s.replace(/^\s+/, "");
  }

  // Small, safe markdown: escape everything first, then add a few inline/block forms.
  function inline(s) {
    s = s.replace(/`([^`]+)`/g, "<code>$1</code>");
    s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>");
    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, function (m, text, url) {
      return '<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + text + "</a>";
    });
    s = s.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, function (m, pre, url) {
      return pre + '<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + url + "</a>";
    });
    return s;
  }

  function markdown(src) {
    var text = esc(src);
    var parts = text.split(/```/);
    var out = "";
    for (var i = 0; i < parts.length; i++) {
      if (i % 2 === 1) {
        out += "<pre><code>" + parts[i].replace(/^[\w-]*\n/, "") + "</code></pre>";
        continue;
      }
      var lines = parts[i].split("\n");
      var list = null;
      var para = [];
      var flush = function () {
        if (para.length) out += "<p>" + inline(para.join("<br>")) + "</p>";
        para = [];
      };
      var closeList = function () {
        if (list) out += "</" + list + ">";
        list = null;
      };
      for (var j = 0; j < lines.length; j++) {
        var line = lines[j];
        var ul = /^\s*[-*•]\s+(.*)$/.exec(line);
        var ol = /^\s*\d+[.)]\s+(.*)$/.exec(line);
        var h = /^\s*#{1,6}\s+(.*)$/.exec(line);
        if (ul || ol) {
          flush();
          var want = ul ? "ul" : "ol";
          if (list !== want) {
            closeList();
            out += "<" + want + ">";
            list = want;
          }
          out += "<li>" + inline((ul || ol)[1]) + "</li>";
        } else if (h) {
          flush();
          closeList();
          out += "<p><strong>" + inline(h[1]) + "</strong></p>";
        } else if (/^\s*$/.test(line)) {
          flush();
          closeList();
        } else {
          closeList();
          para.push(line);
        }
      }
      flush();
      closeList();
    }
    return out;
  }

  var CSS =
    ":host{display:block;height:100%}" +
    ".wrap{box-sizing:border-box;display:flex;flex-direction:column;" +
    "height:var(--kit-chat-height,calc(100vh - var(--header-height,56px) - 16px));" +
    "max-width:880px;margin:0 auto;padding:8px;gap:8px;font-family:var(--kit-font,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,system-ui,sans-serif);" +
    "color:var(--kit-text,rgba(255,255,255,0.95))}" +
    "@supports (height:100dvh){.wrap{height:var(--kit-chat-height,calc(100dvh - var(--header-height,56px) - 16px))}}" +
    ".glass{background:var(--kit-surface,linear-gradient(145deg,rgba(255,255,255,0.17) 0%,rgba(255,255,255,0.05) 100%));" +
    "border:1px solid var(--kit-stroke,rgba(255,255,255,0.24));box-shadow:var(--kit-shadow,inset 0 1px 0 rgba(255,255,255,0.40),0 12px 32px rgba(3,10,45,0.35));" +
    "-webkit-backdrop-filter:var(--kit-blur,blur(28px) saturate(115%));backdrop-filter:var(--kit-blur,blur(28px) saturate(115%))}" +
    ".head{display:flex;align-items:center;gap:12px;padding:10px 12px 10px 16px;border-radius:var(--kit-radius,28px)}" +
    ".head ha-icon{--mdc-icon-size:26px;color:var(--kit-accent,#0a84ff);flex:none}" +
    ".ttl{flex:1;min-width:0}" +
    ".ttl b{display:block;font-size:var(--kit-size-name,15px);font-weight:600}" +
    ".ttl span{display:block;font-size:var(--kit-size-label,12px);color:var(--kit-text-dim,rgba(255,255,255,0.68));white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    "button{font:inherit;color:inherit;cursor:pointer}" +
    ".pill{min-height:44px;padding:0 16px;border-radius:22px;background:transparent;border:1px solid var(--kit-button-stroke,rgba(255,255,255,0.75));font-size:var(--kit-size-label,12px);font-weight:600}" +
    ".pill:disabled{opacity:0.4;cursor:default}" +
    ".log{flex:1;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:12px;border-radius:var(--kit-radius,28px);display:flex;flex-direction:column;gap:10px}" +
    ".msg{max-width:86%;padding:10px 14px;border-radius:20px;font-size:15px;line-height:1.42;word-wrap:break-word;overflow-wrap:anywhere}" +
    ".msg p{margin:0 0 6px}.msg p:last-child{margin-bottom:0}" +
    ".msg ul,.msg ol{margin:2px 0 6px;padding-left:20px}" +
    ".msg code{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:13px;background:rgba(0,0,0,0.22);padding:1px 5px;border-radius:6px}" +
    ".msg pre{margin:4px 0 6px;padding:8px 10px;background:rgba(0,0,0,0.28);border-radius:var(--kit-radius-small,14px);overflow-x:auto}" +
    ".msg pre code{background:none;padding:0}" +
    ".msg a{color:inherit;text-decoration:underline}" +
    ".user{align-self:flex-end;background:var(--kit-accent,#0a84ff);color:#fff;border-bottom-right-radius:6px;white-space:pre-wrap}" +
    ".bot{align-self:flex-start;background:var(--kit-surface-strong,rgba(255,255,255,0.10));border:1px solid var(--kit-stroke,rgba(255,255,255,0.24));border-bottom-left-radius:6px}" +
    ".err{align-self:flex-start;color:var(--kit-alert,#ff453a);border-color:var(--kit-alert,#ff453a)}" +
    ".meta{font-size:11px;color:var(--kit-text-dim,rgba(255,255,255,0.68));margin-top:4px}" +
    ".dots span{display:inline-block;width:7px;height:7px;margin:0 2px;border-radius:50%;background:currentColor;opacity:0.35;animation:kc 1.2s infinite ease-in-out}" +
    ".dots span:nth-child(2){animation-delay:.2s}.dots span:nth-child(3){animation-delay:.4s}" +
    "@keyframes kc{0%,80%,100%{opacity:.25}40%{opacity:.95}}" +
    ".empty{margin:auto;text-align:center;color:var(--kit-text-dim,rgba(255,255,255,0.68));font-size:14px;max-width:420px}" +
    ".empty ha-icon{--mdc-icon-size:40px;display:block;margin:0 auto 8px;color:var(--kit-accent,#0a84ff)}" +
    ".sugg{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin-top:14px}" +
    ".sugg button{min-height:36px;padding:6px 14px;border-radius:18px;background:var(--kit-surface-strong,rgba(255,255,255,0.10));border:1px solid var(--kit-stroke,rgba(255,255,255,0.24));font-size:13px}" +
    ".bar{display:flex;align-items:flex-end;gap:8px;padding:8px;border-radius:var(--kit-radius,28px)}" +
    "textarea{flex:1;min-height:44px;max-height:160px;resize:none;box-sizing:border-box;padding:12px 14px;border-radius:22px;border:1px solid var(--kit-stroke,rgba(255,255,255,0.24));" +
    "background:rgba(0,0,0,0.18);color:inherit;font:inherit;font-size:16px;line-height:1.3;outline:none}" +
    "textarea::placeholder{color:var(--kit-text-dim,rgba(255,255,255,0.68))}" +
    "textarea:focus{border-color:var(--kit-accent,#0a84ff)}" +
    ".send{flex:none;width:44px;height:44px;border-radius:50%;border:none;background:var(--kit-accent,#0a84ff);color:#fff;display:flex;align-items:center;justify-content:center}" +
    ".send:disabled{opacity:0.4;cursor:default}" +
    ".send ha-icon{--mdc-icon-size:22px}";

  function KitChatCard() {
    return Reflect.construct(HTMLElement, [], KitChatCard);
  }
  KitChatCard.prototype = Object.create(HTMLElement.prototype);
  KitChatCard.prototype.constructor = KitChatCard;
  Object.setPrototypeOf(KitChatCard, HTMLElement);

  KitChatCard.prototype.setConfig = function (config) {
    if (!config) throw new Error("kit-chat-card: missing config");
    if (config.suggestions && !Array.isArray(config.suggestions)) {
      throw new Error("kit-chat-card: suggestions must be a list");
    }
    this._config = config;
    this._loaded = false;
    if (this._root) this._render();
  };

  KitChatCard.prototype.getCardSize = function () {
    return 12;
  };

  KitChatCard.prototype.getGridOptions = function () {
    return { columns: 12, rows: 12, min_rows: 8 };
  };

  Object.defineProperty(KitChatCard.prototype, "hass", {
    get: function () {
      return this._hass;
    },
    set: function (hass) {
      var first = !this._hass;
      this._hass = hass;
      if (first || !this._loaded) {
        this._load();
        this._render();
      }
    }
  });

  KitChatCard.prototype.connectedCallback = function () {
    if (!this._root) {
      this._root = this.attachShadow({ mode: "open" });
      this._messages = [];
      this._busy = false;
    }
    this._render();
  };

  KitChatCard.prototype.disconnectedCallback = function () {
    if (this._timer) clearInterval(this._timer);
    this._timer = null;
  };

  KitChatCard.prototype._target = function () {
    var c = this._config || {};
    if (c.pipeline_id) return { kind: "pipeline", id: c.pipeline_id };
    if (c.agent_id) return { kind: "agent", id: c.agent_id };
    return { kind: "pipeline", id: "" }; // preferred pipeline
  };

  KitChatCard.prototype._storeKey = function () {
    var t = this._target();
    var user = this._hass && this._hass.user ? this._hass.user.id : "anon";
    return STORE_PREFIX + user + ":" + t.kind + ":" + (t.id || "preferred");
  };

  KitChatCard.prototype._load = function () {
    if (!this._hass || !this._config) return;
    this._loaded = true;
    this._messages = [];
    this._conversationId = null;
    try {
      var raw = window.sessionStorage.getItem(this._storeKey());
      if (!raw) return;
      var d = JSON.parse(raw);
      if (!d || Date.now() - (d.ts || 0) > STORE_MAX_AGE_MS) return;
      this._messages = d.messages || [];
      this._conversationId = d.conversation_id || null;
    } catch (e) {
      /* storage blocked or bad JSON: start empty */
    }
  };

  KitChatCard.prototype._save = function () {
    try {
      var msgs = this._messages.filter(function (m) {
        return !m.pending;
      });
      if (msgs.length > MAX_MESSAGES) msgs = msgs.slice(msgs.length - MAX_MESSAGES);
      window.sessionStorage.setItem(
        this._storeKey(),
        JSON.stringify({ ts: Date.now(), conversation_id: this._conversationId, messages: msgs })
      );
    } catch (e) {
      /* ignore */
    }
  };

  KitChatCard.prototype._newChat = function () {
    if (this._busy) return;
    this._messages = [];
    this._conversationId = null;
    try {
      window.sessionStorage.removeItem(this._storeKey());
    } catch (e) {
      /* ignore */
    }
    this._render();
    this._focus();
  };

  KitChatCard.prototype._focus = function () {
    var ta = this._root && this._root.querySelector("textarea");
    if (ta) ta.focus();
  };

  KitChatCard.prototype._render = function () {
    if (!this._root || !this._config) return;
    var c = this._config;
    var self = this;
    var title = c.title || "Assistant";
    var subtitle = c.subtitle || "Home Assistant Assist";
    var placeholder = c.placeholder || "Message";
    var draft = "";
    var old = this._root.querySelector("textarea");
    if (old) draft = old.value;

    var html =
      "<style>" + CSS + "</style>" +
      '<div class="wrap">' +
      '<div class="head glass"><ha-icon icon="' + esc(c.icon || "mdi:robot-happy-outline") + '"></ha-icon>' +
      '<div class="ttl"><b>' + esc(title) + "</b><span>" + esc(subtitle) + "</span></div>" +
      '<button class="pill" id="new"' + (this._busy || !this._messages.length ? " disabled" : "") + ">New chat</button></div>" +
      '<div class="log glass" id="log">';

    if (!this._messages.length) {
      html += '<div class="empty"><ha-icon icon="mdi:chat-processing-outline"></ha-icon>' +
        esc(c.empty_text || "Ask a question or give a command.") ;
      if (c.suggestions && c.suggestions.length) {
        html += '<div class="sugg">';
        for (var s = 0; s < c.suggestions.length; s++) {
          html += '<button data-s="' + s + '">' + esc(c.suggestions[s]) + "</button>";
        }
        html += "</div>";
      }
      html += "</div>";
    }
    for (var i = 0; i < this._messages.length; i++) {
      var m = this._messages[i];
      if (m.role === "user") {
        html += '<div class="msg user">' + esc(m.text) + "</div>";
      } else if (m.pending && !m.text) {
        html += '<div class="msg bot"><span class="dots"><span></span><span></span><span></span></span>' +
          '<div class="meta" data-elapsed="1">' + this._elapsedText(m) + "</div></div>";
      } else {
        html += '<div class="msg bot' + (m.error ? " err" : "") + '">' + markdown(m.text) +
          (m.meta ? '<div class="meta">' + esc(m.meta) + "</div>" : "") + "</div>";
      }
    }
    html += "</div>" +
      '<div class="bar glass"><textarea rows="1" placeholder="' + esc(placeholder) + '"' +
      (this._busy ? " disabled" : "") + "></textarea>" +
      '<button class="send" id="send" title="Send"' + (this._busy ? " disabled" : "") +
      '><ha-icon icon="mdi:arrow-up"></ha-icon></button></div></div>';

    this._root.innerHTML = html;
    var ta = this._root.querySelector("textarea");
    ta.value = draft;
    this._autosize(ta);
    ta.addEventListener("input", function () {
      self._autosize(ta);
    });
    ta.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter" && !ev.shiftKey && !ev.isComposing) {
        ev.preventDefault();
        self._send(ta.value);
      }
    });
    this._root.getElementById("send").addEventListener("click", function () {
      self._send(ta.value);
    });
    this._root.getElementById("new").addEventListener("click", function () {
      self._newChat();
    });
    var sugg = this._root.querySelectorAll(".sugg button");
    for (var k = 0; k < sugg.length; k++) {
      sugg[k].addEventListener("click", function (ev) {
        var idx = Number(ev.currentTarget.getAttribute("data-s"));
        self._send(c.suggestions[idx]);
      });
    }
    var log = this._root.getElementById("log");
    log.scrollTop = log.scrollHeight;
  };

  KitChatCard.prototype._autosize = function (ta) {
    ta.style.height = "auto";
    ta.style.height = Math.min(ta.scrollHeight + 2, 160) + "px";
  };

  KitChatCard.prototype._elapsedText = function (m) {
    var sec = Math.round((Date.now() - (m.started || Date.now())) / 1000);
    return sec < 3 ? "Thinking…" : "Thinking… " + sec + " s";
  };

  KitChatCard.prototype._tick = function () {
    var self = this;
    if (this._timer) clearInterval(this._timer);
    this._timer = setInterval(function () {
      var last = self._messages[self._messages.length - 1];
      if (!self._busy || !last || !last.pending) {
        clearInterval(self._timer);
        self._timer = null;
        return;
      }
      var el = self._root && self._root.querySelector("[data-elapsed]");
      if (el) el.textContent = self._elapsedText(last);
    }, 1000);
  };

  KitChatCard.prototype._updateStreaming = function (msg) {
    // Update only the last bubble while text streams in (no full re-render per token).
    var log = this._root && this._root.getElementById("log");
    if (!log) return;
    var bubbles = log.querySelectorAll(".msg");
    var el = bubbles[bubbles.length - 1];
    if (!el || el.classList.contains("user")) return this._render();
    var nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
    el.innerHTML = markdown(msg.text);
    if (nearBottom) log.scrollTop = log.scrollHeight;
  };

  KitChatCard.prototype._finish = function (msg, text, err) {
    msg.pending = false;
    msg.text = text || (err ? "" : "(no answer)");
    if (err) {
      msg.error = true;
      msg.text = err;
    }
    msg.meta = Math.round((Date.now() - msg.started) / 1000) + " s";
    delete msg.started;
    this._busy = false;
    this._save();
    this._render();
    this._focus();
  };

  KitChatCard.prototype._send = function (raw) {
    var text = String(raw || "").replace(/^\s+|\s+$/g, "");
    if (!text || this._busy || !this._hass) return;
    var self = this;
    var ta = this._root.querySelector("textarea");
    if (ta) ta.value = "";
    this._messages.push({ role: "user", text: text });
    var reply = { role: "assistant", text: "", pending: true, started: Date.now() };
    this._messages.push(reply);
    this._busy = true;
    this._save();
    this._render();
    this._tick();

    var t = this._target();
    if (t.kind === "agent") {
      var msg = { type: "conversation/process", text: text, agent_id: t.id };
      if (this._conversationId) msg.conversation_id = this._conversationId;
      if (this._config.language) msg.language = this._config.language;
      this._hass.connection.sendMessagePromise(msg).then(
        function (res) {
          if (res && res.conversation_id) self._conversationId = res.conversation_id;
          self._finish(reply, stripThink(self._speech(res && res.response)));
        },
        function (e) {
          self._finish(reply, null, "Error: " + ((e && e.message) || "request failed"));
        }
      );
      return;
    }

    var run = {
      type: "assist_pipeline/run",
      start_stage: "intent",
      end_stage: "intent",
      input: { text: text },
      conversation_id: this._conversationId || null
    };
    if (t.id) run.pipeline = t.id;
    var unsub = null;
    var done = false;
    var stop = function () {
      done = true;
      if (unsub) {
        try {
          unsub();
        } catch (e) {
          /* already closed */
        }
        unsub = null;
      }
    };
    var streamed = "";
    this._hass.connection
      .subscribeMessage(function (ev) {
        if (done) return;
        var d = (ev && ev.data) || {};
        if (ev.type === "intent-progress" && d.chat_log_delta) {
          var delta = d.chat_log_delta;
          if (delta.role === "assistant" && streamed && !/\n$/.test(streamed)) streamed += "\n\n";
          if (typeof delta.content === "string") {
            streamed += delta.content;
            reply.text = stripThink(streamed);
            if (reply.text) self._updateStreaming(reply);
          }
        } else if (ev.type === "intent-end") {
          var out = d.intent_output || {};
          if (out.conversation_id) self._conversationId = out.conversation_id;
          var final = stripThink(self._speech(out.response)) || reply.text;
          stop();
          self._finish(reply, final);
        } else if (ev.type === "error") {
          stop();
          self._finish(reply, null, "Error: " + (d.message || d.code || "pipeline failed"));
        } else if (ev.type === "run-end" && !done) {
          stop();
          self._finish(reply, reply.text);
        }
      }, run)
      .then(
        function (u) {
          if (done) {
            try {
              u();
            } catch (e) {
              /* ignore */
            }
          } else {
            unsub = u;
          }
        },
        function (e) {
          if (!done) {
            done = true;
            self._finish(reply, null, "Error: " + ((e && e.message) || "could not start Assist"));
          }
        }
      );
  };

  KitChatCard.prototype._speech = function (response) {
    if (!response || !response.speech) return "";
    var sp = response.speech;
    if (sp.plain && sp.plain.speech) return sp.plain.speech;
    if (sp.ssml && sp.ssml.speech) return sp.ssml.speech;
    return "";
  };

  KitChatCard.getStubConfig = function () {
    return { title: "Assistant", suggestions: ["What can you do?"] };
  };

  if (!customElements.get("kit-chat-card")) {
    customElements.define("kit-chat-card", KitChatCard);
    window.customCards = window.customCards || [];
    window.customCards.push({
      type: "kit-chat-card",
      name: "Kit chat",
      description: "Glass chat page for Home Assistant Assist (any conversation agent or pipeline).",
      preview: false
    });
    console.info("%c kit-chat-card " + VERSION + " ", "background:#0a84ff;color:#fff;border-radius:4px");
  }
})();
