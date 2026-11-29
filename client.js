;(function () {
  'use strict';

  var PACKAGE = 'dsh-status-dashboard';

  function mountPrefixOf(baseURI) {
    if (!baseURI) return '';
    try {
      var url = new URL(baseURI);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
      var path = url.pathname.replace(/\/+$/, '');
      if (/\/[^/]*\.[^/]*$/.test(path)) path = path.replace(/\/[^/]*$/, '');
      return path;
    } catch (error) {
      return '';
    }
  }

  var ROUTE_PATH = mountPrefixOf(document.baseURI) + '/dsh-status-2417';

  function installStyle() {
    var style = document.createElement('style');
    style.dataset.dshStatus = '060-trigger';
    style.textContent = [
      '.dsh060-root{position:fixed;z-index:60;top:calc((var(--dsh-windows-titlebar-height,var(--dsh-frame-top-clearance,40px)) - 26px)/2);right:calc(100vw - env(titlebar-area-x,0px) - env(titlebar-area-width,calc(100vw - 138px)) + 8px);font:inherit;-webkit-app-region:no-drag}',
      '.dsh060-trigger{display:inline-flex;align-items:center;gap:7px;height:26px;padding:0 9px;border:1px solid transparent;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary,#6b7280);font-size:12px;line-height:1;cursor:pointer;transition:background .12s,border-color .12s,color .12s;-webkit-app-region:no-drag}',
      '.dsh060-trigger:hover{border-color:var(--dsw-alias-border-l3,rgba(127,127,127,.2));background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));color:var(--dsw-alias-label-primary,#111)}',
      '.dsh060-trigger:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4d6bfe);outline-offset:2px}',
      '.dsh060-trigger:disabled{cursor:wait;opacity:.62}',
      '.dsh060-dot{width:7px;height:7px;flex:0 0 auto;border-radius:50%;background:var(--dsh060-color,#8a8f98)}',
      '@media (prefers-reduced-motion:no-preference){.dsh060-dot[data-state="bad"]{animation:dsh060-pulse 1.8s ease-out infinite}}',
      '@keyframes dsh060-pulse{0%{box-shadow:0 0 0 0 rgba(229,72,77,.42)}70%,100%{box-shadow:0 0 0 5px rgba(229,72,77,0)}}',
    ].join('');
    document.head.appendChild(style);
    return function () { style.remove(); };
  }

  function makeModule(React) {
    var h = React.createElement;
    var useCallback = React.useCallback;
    var useEffect = React.useEffect;
    var useRef = React.useRef;
    var useState = React.useState;

    function App() {
      var launchingRef = useRef(false);
      var aliveRef = useRef(true);
      var statusState = useState({ overall: 'unknown', error: '' });
      var status = statusState[0];
      var setStatus = statusState[1];
      var launchState = useState(false);
      var launching = launchState[0];
      var setLaunching = launchState[1];

      var loadStatus = useCallback(function () {
        var controller = new AbortController();
        /* 与 0.5.0 保持一致的请求参数：DSH 的协议转发/门禁对 accept 与 cache 敏感，
           0.6.0 原本什么都不带，导致同源 fetch 取不到数据。 */
        fetch(ROUTE_PATH + '/summary', {
          headers: { accept: 'application/json' },
          cache: 'no-store',
          credentials: 'same-origin',
          signal: controller.signal,
        }).then(function (response) {
          /* dsh-app:// 自定义协议下 response.json() 不可靠（0.5.0 用 text() 才能工作）。
             先取文本再自己 parse，并把状态与长度打进日志便于定位。 */
          return response.text().then(function (text) {
            try { console.log('[dsh-status-060] resp status=' + response.status + ' ct=' + (response.headers.get('content-type') || '-') + ' len=' + text.length); } catch (e) {}
            var parsed = null;
            try { parsed = JSON.parse(text); } catch (e) { parsed = null; }
            if (!response.ok || !parsed) throw new Error('status unavailable (HTTP ' + response.status + ')');
            return parsed;
          });
        }).then(function (payload) {
          if (!aliveRef.current) return;
          setStatus({ overall: payload.ok && payload.data ? payload.data.overall : 'unknown', error: '' });
        }).catch(function (error) {
          if (aliveRef.current && error.name !== 'AbortError') {
            /* 诊断：把真实失败原因送进 DSH 日志，便于定位是路径错还是被拦。 */
            try { console.error('[dsh-status-060] summary 失败 url=' + ROUTE_PATH + '/summary baseURI=' + document.baseURI + ' err=' + String((error && error.message) || error)); } catch (e) {}
            setStatus({ overall: 'unknown', error: '状态读取失败', errorKind: 'status' });
          }
        });
        return function () { controller.abort(); };
      }, []);

      useEffect(function () {
        aliveRef.current = true;
        var cancel = loadStatus();
        var timer = setInterval(loadStatus, 60_000);
        return function () {
          aliveRef.current = false;
          clearInterval(timer);
          cancel();
        };
      }, [loadStatus]);

      var launch = useCallback(function () {
        if (launchingRef.current) return;
        launchingRef.current = true;
        setLaunching(true);
        fetch(ROUTE_PATH + '/desktop/launch?action=dashboard', {
          method: 'POST',
          headers: { accept: 'application/json' },
          cache: 'no-store',
          credentials: 'same-origin',
        }).then(function (response) {
          return response.text().then(function (text) {
            var parsed = null;
            try { parsed = JSON.parse(text); } catch (e) { parsed = null; }
            if (!response.ok || !parsed) throw new Error('启动失败 (HTTP ' + response.status + ')');
            return parsed;
          });
        }).then(function (payload) {
          if (!payload.ok) throw new Error(payload.error || '无法启动仪表盘');
        }).catch(function (error) {
          setStatus({ overall: 'unknown', error: '仪表盘启动失败', errorKind: 'launch', detail: String(error.message || error) });
        }).finally(function () {
          launchingRef.current = false;
          setLaunching(false);
        });
      }, []);

      var colors = {
        operational: 'var(--dsw-alias-state-success-primary,#22a06b)',
        degraded: 'var(--dsw-alias-state-warn-primary,#d97706)',
        maintenance: 'var(--dsw-alias-brand-primary,#4d6bfe)',
        outage: 'var(--dsw-alias-state-error-primary,#e5484d)',
      };
      var label = status.errorKind === 'launch' ? '仪表盘启动失败' : status.errorKind === 'status' ? '状态读取失败' : status.overall === 'operational' ? '运行正常' : status.overall === 'degraded' ? '性能波动' : '运行监控';
      var title = status.error
        ? '打开 DeepSeek 独立仪表盘；' + status.error + (status.detail ? '：' + status.detail : '')
        : launching ? '正在打开独立仪表盘…' : '打开 DeepSeek 独立仪表盘';

      return h('div', { className: 'dsh060-root' },
        h('button', {
          className: 'dsh060-trigger',
          type: 'button',
          disabled: launching,
          title: title,
          'aria-label': launching ? '正在打开 DeepSeek 独立仪表盘' : '打开 DeepSeek 独立仪表盘',
          onClick: launch,
        },
          h('span', {
            className: 'dsh060-dot',
            'data-state': status.error || ['outage', 'degraded'].includes(status.overall) ? 'bad' : 'unknown',
            style: { '--dsh060-color': status.error ? colors.outage : (colors[status.overall] || '#8a8f98') },
          }),
          h('span', null, launching ? '启动中' : label),
        ),
      );
    }

    return {
      name: 'status-dashboard',
      inject: ['slots'],
      apply: function (ctx) {
        ctx.effect(function () { return installStyle(); }, 'dsh-status: trigger-styles');
        ctx.slots.inject('shell.overlay', function* () {
          yield ctx.slots.register({ name: 'shell.overlay', id: 'status-dashboard', order: 900 }, function () {
            return h(App, {});
          });
        });
      },
    };
  }

  window.__ModuleLoader__.load({
    id: PACKAGE,
    factory: function (require) { return makeModule(require('react')); },
  });
})();
