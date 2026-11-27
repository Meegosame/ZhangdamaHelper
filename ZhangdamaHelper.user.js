// ==UserScript==
// @name         张大妈助手
// @namespace    https://github.com/Meegosame/ZhangdamaHelper
// @version      1.0.0
// @description  在 smzdm.com 全站屏蔽 AI 文章（默认作者「张大妈」）：列表卡片整块隐藏、不留空白，榜单格子改为遮罩 + 「AI 生成内容」标识并可点「显示」放行；左侧导航可加「旧版社区好文」入口；可屏蔽首页轮播广告、好价页推广位与榜单页顶部图片广告。三项功能均可在油猴菜单里开关。
// @author       meego
// @homepageURL  https://github.com/Meegosame/ZhangdamaHelper
// @supportURL   https://github.com/Meegosame/ZhangdamaHelper/issues
// @downloadURL  https://raw.githubusercontent.com/Meegosame/ZhangdamaHelper/main/ZhangdamaHelper.user.js
// @updateURL    https://raw.githubusercontent.com/Meegosame/ZhangdamaHelper/main/ZhangdamaHelper.user.js
// @license      MIT
// @match        *://*.smzdm.com/*
// @match        *://smzdm.com/*
// @run-at       document-start
// @grant        GM_registerMenuCommand
// @grant        GM_unregisterMenuCommand
// @grant        GM_getValue
// @grant        GM_setValue
// @noframes
// ==/UserScript==

/*
 * 功能：
 *   1. 屏蔽 AI 文章：列表卡片整块隐藏；榜单格子保留位置、改盖遮罩，点「显示」放行；详情页用提示卡片替代正文。
 *   2. 旧版社区好文入口：在左侧导航「好价」下方插入入口，指向 https://post.smzdm.com/。
 *   3. 屏蔽广告：首页轮播（home-banner）、好价页列表上方推广区（list-promo）、榜单页顶部图片广告（ranking-banner）。
 *
 * 油猴菜单（点浏览器扩展图标 → 张大妈助手）：
 *   ☑ 屏蔽 AI 文章（张大妈）：已开启 / 已关闭
 *   ☑ 显示旧版社区好文入口：已开启 / 已关闭
 *   ☑ 屏蔽广告：已开启 / 已关闭
 */

(function () {
  'use strict';

  /* ==================== 配置区 ==================== */
  const CONFIG = {
    /** 屏蔽 AI 文章，默认开启 */
    defaultEnabled: true,

    /** 屏蔽名单：作者昵称精确匹配 */
    blockedAuthors: ['张大妈'],

    /** 作者昵称包含这些词即屏蔽 */
    blockedKeywords: [],

    /** 详情页命中时用提示卡片替代正文 */
    detailPageNotice: true,

    /** 默认显示「旧版社区好文」入口 */
    defaultShowLegacyEntry: true,

    /** 「旧版社区好文」入口文案与链接 */
    legacyEntryLabel: '旧版社区好文',
    legacyEntryHref: 'https://post.smzdm.com/',

    /** 榜单格子命中时改用遮罩（隐藏会留下一格空白） */
    maskRankingCards: true,

    /** 遮罩上的按钮文字与说明 */
    maskBadgeText: '显示',
    maskBadgeDesc: 'AI 生成内容',

    /** 默认屏蔽广告位 */
    defaultBlockAds: true,

    /** 控制台调试日志 */
    debug: false,
  };
  /* ================================================ */

  const HIDE_CLASS = 'smzdm-author-blocked';
  const NOTICE_CLASS = 'smzdm-block-notice';
  const TOAST_CLASS = 'smzdm-block-toast';
  const BODY_FLAG = 'data-smzdm-blocked';
  const LEGACY_ATTR = 'data-smzdm-legacy-entry';

  /** 广告位：命中后加类 + 内联隐藏；广告开关的 CSS 兜底挂在 <html> 上 */
  const AD_CLASS = 'smzdm-ad-blocked';
  const AD_ATTR = 'data-smzdm-ad';
  const ADS_ON_ATTR = 'data-smzdm-ads';

  /** 广告位容器：内容或推广位 */
  const AD_SELECTORS = [
    '[data-feed-card-id*="banner"]',   // 首页瀑布流里的轮播广告卡
    '.feed-banner-card',
    'section.list-promo--no-banner',   // 好价页列表上方推广区
    'section.list-promo',
    '.ranking-banner__stage',          // 榜单页顶部图片广告
    '.ranking-banner',
  ];

  /** 榜单卡片：命中后加遮罩而不是隐藏 */
  const MASK_CLASS = 'smzdm-ai-masked';
  const MASK_NODE = 'smzdm-ai-mask';
  const RANKING_ZONE_SELECTOR = '.ranking-section, .ranking-card';

  const STORE_KEY_ENABLED = 'smzdm_ai_block_enabled';
  const STORE_KEY_LEGACY = 'smzdm_legacy_entry_shown';
  const STORE_KEY_ADS = 'smzdm_ad_block_enabled';

  /** Vue 挂载后会在这些根节点上留下 __vue_app__ */
  const APP_ROOT_SELECTOR = '#__nuxt, #app, [data-server-rendered]';

  /** 非 Vue 页面等这么久后仍插入入口 */
  const MOUNT_FALLBACK_MS = 5000;

  const scriptStart = Date.now();

  /** 超过此长度的容器不当作卡片，避免误隐藏整页 */
  const MAX_CARD_TEXT = 6000;

  /** 作者名所在元素，兼容新旧多套 DOM */
  const AUTHOR_SELECTOR = [
    'a.z-avatar-name',
    '[class*="avatar-name"]',
    '.feed-article-card__author-name',
    '[class*="author-name"]',
    '[class*="author__name"]',
    'a[href*="zhiyou.smzdm.com/member"]',
    'a[href*="zhiyou.smzdm.com/u/"]',
    '[class*="author"]',
  ].join(',');

  /** 卡片容器兜底（用精确 class，避免命中外层包裹） */
  const CARD_BOX_SELECTOR = [
    '.feed-article-card',
    '.feed-block',
    '[class*="feed-row"]',
    '[class*="z-feed-item"]',
    '[class*="article-item"]',
    '[class*="feed-item"]',
  ].join(',');

  /** 这些区域里的同名昵称不是文章作者（评论区、脚本自己的提示卡片） */
  const SKIP_ZONE_SELECTOR = [
    '.comment-item',
    '.comment-reply-item',
    '[class*="comment-editor"]',
    '[class*="reply-item"]',
    '.' + NOTICE_CLASS,
  ].join(',');

  /* ---------------------------- 基础工具 ---------------------------- */

  const storage = {
    get: function (key, fallback) {
      try {
        if (typeof GM_getValue === 'function') {
          const v = GM_getValue(key, undefined);
          if (v !== undefined && v !== null && !(v && typeof v.then === 'function')) return v;
        }
      } catch (e) {}
      try {
        const raw = localStorage.getItem('wb:' + key);
        if (raw !== null) return JSON.parse(raw);
      } catch (e) {}
      return fallback;
    },
    set: function (key, value) {
      try {
        if (typeof GM_setValue === 'function') GM_setValue(key, value);
      } catch (e) {}
      try {
        localStorage.setItem('wb:' + key, JSON.stringify(value));
      } catch (e) {}
    },
  };

  const state = {
    enabled: storage.get(STORE_KEY_ENABLED, CONFIG.defaultEnabled) !== false,
    showLegacy: storage.get(STORE_KEY_LEGACY, CONFIG.defaultShowLegacyEntry) !== false,
    blockAds: storage.get(STORE_KEY_ADS, CONFIG.defaultBlockAds) !== false,
  };

  const hiddenCards = new Set();      // 已隐藏的卡片
  const maskedCards = new Set();      // 已加遮罩的榜单卡片
  const hiddenAds = new Set();        // 已隐藏的广告位
  const allowedCards = new WeakSet(); // 用户点「显示」放行的卡片
  const detailState = { body: null, notice: null };

  let legacyEntryEl = null;
  let legacyVerifyRounds = 0;
  let styleInjected = false;
  let scanTimer = 0;
  let menuIds = [];
  let maskGuardInstalled = false;

  function log() {
    if (!CONFIG.debug) return;
    const args = Array.prototype.slice.call(arguments);
    console.log.apply(console, ['%c[张大妈助手]', 'color:#f04844;font-weight:600'].concat(args));
  }

  function normalize(text) {
    return String(text == null ? '' : text).replace(/[\s\u200b\u200c\u200d\ufeff]+/g, '');
  }

  function toast(text) {
    try {
      if (!document.body) return;
      const el = document.createElement('div');
      el.className = TOAST_CLASS;
      el.textContent = text;
      document.body.appendChild(el);
      window.setTimeout(function () {
        el.style.opacity = '0';
        window.setTimeout(function () {
          if (el.parentNode) el.parentNode.removeChild(el);
        }, 320);
      }, 1800);
    } catch (e) {}
  }

  /* ------------------------------ 样式 ------------------------------ */

  function injectStyle() {
    if (styleInjected) return;
    const host = document.head || document.documentElement;
    if (!host) return;

    const style = document.createElement('style');
    style.id = 'smzdm-helper-style';
    style.textContent = [
      // 被隐藏的卡片
      '.' + HIDE_CLASS + '{display:none!important;margin:0!important;padding:0!important;',
      'border:0!important;height:0!important;min-height:0!important;overflow:hidden!important;}',

      // 详情页提示卡片
      '.' + NOTICE_CLASS + '{box-sizing:border-box;max-width:760px;margin:24px auto;padding:26px 22px;',
      'border:1px solid #ececec;border-radius:10px;background:#fafafa;color:#333;',
      'font:14px/1.75 -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;text-align:center;}',
      '.' + NOTICE_CLASS + '__title{font-size:17px;font-weight:600;margin:0 0 8px;}',
      '.' + NOTICE_CLASS + '__desc{margin:0 0 16px;color:#8a8a8a;font-size:13px;}',
      '.' + NOTICE_CLASS + '__btn{appearance:none;cursor:pointer;border:1px solid #ddd;background:#fff;',
      'border-radius:6px;padding:6px 16px;font-size:13px;color:#555;}',
      '.' + NOTICE_CLASS + '__btn:hover{border-color:#f04844;color:#f04844;}',

      // 底部提示
      '.' + TOAST_CLASS + '{position:fixed;left:50%;bottom:34px;transform:translateX(-50%);z-index:2147483647;',
      'background:rgba(32,32,32,.92);color:#fff;padding:9px 18px;border-radius:20px;',
      'font:13px/1.6 -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;',
      'box-shadow:0 6px 20px rgba(0,0,0,.2);opacity:1;transition:opacity .3s;pointer-events:none;}',

      // 侧边栏收窄时标签只有 80px 宽，入口文案需要缩小字号才不被省略
      '@media (max-width:1079.98px){a[' + LEGACY_ATTR + '] .app-sidebar__nav-label{font-size:12.5px;}}',

      // 榜单卡片遮罩：卡片保留占位，上层盖半透明膜
      '.' + MASK_CLASS + '{position:relative!important;overflow:hidden!important;}',
      '.' + MASK_NODE + '{position:absolute;inset:0;z-index:20;display:flex;flex-direction:column;',
      'align-items:center;justify-content:center;gap:7px;background:rgba(255,255,255,.62);',
      '-webkit-backdrop-filter:blur(2px) saturate(.5);backdrop-filter:blur(2px) saturate(.5);',
      'pointer-events:auto;cursor:default;border-radius:inherit;}',
      '.' + MASK_NODE + '__badge{pointer-events:auto;cursor:pointer;appearance:none;border:0;',
      'display:flex;align-items:center;justify-content:center;min-width:56px;padding:7px 16px;border-radius:10px;',
      'background:linear-gradient(135deg,#ff5a4e,#e13028);color:#fff;',
      'font:800 18px/1.2 -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;',
      'letter-spacing:1px;box-shadow:0 6px 18px rgba(225,48,40,.38);',
      'transition:transform .15s,box-shadow .15s,filter .15s;}',
      '.' + MASK_NODE + '__badge:hover{filter:brightness(1.06);transform:translateY(-1px);',
      'box-shadow:0 8px 22px rgba(225,48,40,.46);}',
      '.' + MASK_NODE + '__badge:active{transform:translateY(0);filter:brightness(.96);}',
      '.' + MASK_NODE + '__badge:focus-visible{outline:2px solid #fff;outline-offset:2px;}',
      '.' + MASK_NODE + '__desc{color:#a8332c;background:rgba(255,255,255,.92);',
      'border:1px solid rgba(255,90,78,.35);font:600 12px/1.4 -apple-system,BlinkMacSystemFont,',
      '"PingFang SC","Microsoft YaHei",sans-serif;letter-spacing:.5px;padding:3px 9px;border-radius:999px;}',

      // 广告位：整块移出文档流，不留占位
      '.' + AD_CLASS + '{display:none!important;margin:0!important;padding:0!important;',
      'border:0!important;height:0!important;min-height:0!important;overflow:hidden!important;}',

      // 广告位 CSS 兜底：由 <html> 上的开关属性控制，站点重渲染或覆盖内联样式后依然生效
      'html[' + ADS_ON_ATTR + '="1"] .feed-banner-card{display:none!important;}',
      'html[' + ADS_ON_ATTR + '="1"] [data-feed-card-id*="banner"]{display:none!important;}',
      'html[' + ADS_ON_ATTR + '="1"] section.list-promo--no-banner{display:none!important;}',
      'html[' + ADS_ON_ATTR + '="1"] section.list-promo{display:none!important;}',
      'html[' + ADS_ON_ATTR + '="1"] .ranking-banner{display:none!important;}',
      'html[' + ADS_ON_ATTR + '="1"] .ranking-banner__stage{display:none!important;}',
      'html[' + ADS_ON_ATTR + '="1"] .feed-masonry__item:has(.feed-banner-card){display:none!important;}',
    ].join('');
    host.appendChild(style);
    styleInjected = true;
  }

  /* ---------------------------- 作者判定 ---------------------------- */

  function isBlockedName(name) {
    const n = normalize(name);
    if (!n) return false;
    for (let i = 0; i < CONFIG.blockedAuthors.length; i++) {
      if (normalize(CONFIG.blockedAuthors[i]) === n) return true;
    }
    for (let i = 0; i < CONFIG.blockedKeywords.length; i++) {
      const k = normalize(CONFIG.blockedKeywords[i]);
      if (k && n.indexOf(k) !== -1) return true;
    }
    return false;
  }

  /** 取元素上的作者昵称：文本优先，其次 title/data-name，最后头像 alt */
  function authorNameOf(el) {
    const text = normalize(el.textContent);
    if (text && text.length <= 32) return text;

    const attr = normalize(el.getAttribute('title') || el.getAttribute('data-name') || '');
    if (attr && attr.length <= 32) return attr;

    if (text.length <= 2 && el.querySelector) {
      const img = el.querySelector('img[alt]');
      if (img) {
        const alt = normalize(img.getAttribute('alt'));
        if (alt && alt.length <= 32) return alt;
      }
    }
    return '';
  }

  /* ---------------------------- 卡片定位 ---------------------------- */

  /** 由作者名元素找到整张卡片：优先 li/article，其次已知卡片容器，最后按同级数量推断 */
  function resolveCard(el) {
    const item = el.closest && el.closest('li, article');
    if (item && item !== el) return item;

    let node = el.parentElement;
    let hops = 0;
    while (node && node !== document.body && hops < 8) {
      if (node.matches && node.matches(CARD_BOX_SELECTOR) && isCardLike(node, el)) return node;
      node = node.parentElement;
      hops++;
    }
    return walkUpToCard(el);
  }

  /** 容器是否算"一张卡片"：排除作者外壳、语义布局容器，以及内部有多位作者的列表 */
  function isCardLike(box, el) {
    if (!box || box === el) return false;
    if (box.matches(AUTHOR_SELECTOR)) return false;
    if (box.matches('ul, ol, main, body, section, nav, header, footer')) return false;
    return box.querySelectorAll(AUTHOR_SELECTOR).length < 3;
  }

  /** 兜底：向上找到"同级里有多张同类节点"的那一层作为卡片边界 */
  function walkUpToCard(el) {
    let node = el;
    for (let i = 0; i < 6; i++) {
      const parent = node.parentElement;
      if (!parent || parent === document.body) break;
      let same = 0;
      for (let j = 0; j < parent.children.length; j++) {
        if (parent.children[j].tagName === node.tagName) same++;
      }
      if (same >= 2) return node;
      node = parent;
    }
    return node === el ? null : node;
  }

  /* ------------------------- 屏蔽 / 遮罩 / 还原 ------------------------- */

  /** 普通列表卡片：整块隐藏，列表自动回流 */
  function hideCard(card, name) {
    if (!card || card.nodeType !== 1) return;
    if (allowedCards.has(card)) return;
    if (hiddenCards.has(card)) return;

    if (!card.classList.contains(HIDE_CLASS)) {
      const textLen = (card.textContent || '').length;
      if (textLen > MAX_CARD_TEXT && !card.matches('li, article')) {
        log('容器过大，跳过', card);
        return;
      }
      card.classList.add(HIDE_CLASS);
      if (card.style) card.style.setProperty('display', 'none', 'important');
    }
    hiddenCards.add(card);
    log('已屏蔽作者「' + name + '」的文章', card);
  }

  /** 榜单格子是否属于"删掉会留空"的排名区域 */
  function isRankingCard(card) {
    if (!CONFIG.maskRankingCards) return false;
    return !!(card && card.closest && card.closest(RANKING_ZONE_SELECTOR));
  }

  /** 榜单卡片：保留占位，盖半透明遮罩 + 「显示」按钮 */
  function maskCard(card) {
    if (!card || card.nodeType !== 1) return;
    if (allowedCards.has(card)) return;

    card.classList.add(MASK_CLASS);
    maskedCards.add(card);

    let box = null;
    for (let i = 0; i < card.children.length; i++) {
      if (card.children[i].classList && card.children[i].classList.contains(MASK_NODE)) {
        box = card.children[i];
        break;
      }
    }
    if (box) return;

    box = document.createElement('div');
    box.className = MASK_NODE;
    box.setAttribute('role', 'presentation');

    // 遮罩是实心挡板：点空白处不跳转，只有「显示」按钮响应
    function blockThrough(ev) {
      if (ev.target && ev.target.closest && ev.target.closest('.' + MASK_NODE + '__badge')) return;
      ev.preventDefault();
      ev.stopPropagation();
      if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
    }
    box.addEventListener('click', blockThrough, true);
    box.addEventListener('auxclick', blockThrough, true);

    const badge = document.createElement('button');
    badge.type = 'button';
    badge.className = MASK_NODE + '__badge';
    badge.textContent = CONFIG.maskBadgeText;
    badge.setAttribute('title', '点击显示这篇 AI 文章');
    badge.addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      revealMaskedCard(card);
    });

    const desc = document.createElement('span');
    desc.className = MASK_NODE + '__desc';
    desc.textContent = CONFIG.maskBadgeDesc;

    box.appendChild(badge);
    box.appendChild(desc);
    card.appendChild(box);
  }

  /** 用户点「显示」：撤掉遮罩并记住这张卡，扫描时不再盖回去 */
  function revealMaskedCard(card) {
    if (!card || card.nodeType !== 1) return;
    allowedCards.add(card);
    maskedCards.delete(card);
    unmaskCard(card);
    log('手动显示榜单卡片', card);
  }

  function unmaskCard(card) {
    if (!card || card.nodeType !== 1) return;
    card.classList.remove(MASK_CLASS);
    for (let i = card.children.length - 1; i >= 0; i--) {
      const child = card.children[i];
      if (child.classList && child.classList.contains(MASK_NODE) && child.parentNode) {
        child.parentNode.removeChild(child);
      }
    }
  }

  /** 卡片里是否仍是被屏蔽的作者 */
  function cardStillBlocked(card) {
    let nodes;
    try {
      nodes = card.querySelectorAll(AUTHOR_SELECTOR);
    } catch (e) {
      return true;
    }
    for (let i = 0; i < nodes.length; i++) {
      const el = nodes[i];
      if (el.closest && el.closest(SKIP_ZONE_SELECTOR)) continue;
      if (isBlockedName(authorNameOf(el))) return true;
    }
    return false;
  }

  /** 复核：轮播与虚拟滚动会复用节点展示别的文章，作者换人时撤销隐藏/遮罩 */
  function revalidateCards() {
    maskedCards.forEach(function (card) {
      if (!card.isConnected) {
        maskedCards.delete(card);
        return;
      }
      if (!cardStillBlocked(card)) {
        unmaskCard(card);
        maskedCards.delete(card);
        log('卡片已复用，撤掉遮罩', card);
      }
    });

    hiddenCards.forEach(function (card) {
      if (!card.isConnected) {
        hiddenCards.delete(card);
        return;
      }
      if (!cardStillBlocked(card)) {
        card.classList.remove(HIDE_CLASS);
        if (card.style) card.style.removeProperty('display');
        hiddenCards.delete(card);
        log('卡片已复用，取消隐藏', card);
      }
    });
  }

  /** 还原所有被屏蔽的文章内容（关开关时调用） */
  function restoreAll() {
    hiddenCards.forEach(function (card) {
      try {
        if (!card.isConnected) return;
        card.classList.remove(HIDE_CLASS);
        if (card.style) card.style.removeProperty('display');
      } catch (e) {}
    });
    hiddenCards.clear();

    maskedCards.forEach(function (card) {
      try {
        unmaskCard(card);
      } catch (e) {}
    });
    maskedCards.clear();

    if (detailState.body) {
      try {
        detailState.body.classList.remove(HIDE_CLASS);
        if (detailState.body.style) detailState.body.style.removeProperty('display');
        detailState.body.removeAttribute(BODY_FLAG);
      } catch (e) {}
      detailState.body = null;
    }
    if (detailState.notice && detailState.notice.parentNode) {
      detailState.notice.parentNode.removeChild(detailState.notice);
    }
    detailState.notice = null;
  }

  function checkAuthorEl(el) {
    if (!el || el.nodeType !== 1) return;
    if (el.closest && el.closest(SKIP_ZONE_SELECTOR)) return;

    const name = authorNameOf(el);
    if (!isBlockedName(name)) return;

    const card = resolveCard(el);
    if (!card) return;

    if (isRankingCard(card)) {
      maskCard(card);
    } else {
      hideCard(card, name);
    }
  }

  /* ------------------------- 详情页接管 ------------------------- */

  function buildNotice(name, body) {
    const box = document.createElement('div');
    box.className = NOTICE_CLASS;

    const title = document.createElement('p');
    title.className = NOTICE_CLASS + '__title';
    title.textContent = '已屏蔽该作者的文章';

    const desc = document.createElement('p');
    desc.className = NOTICE_CLASS + '__desc';
    desc.textContent = '作者「' + name + '」在你的屏蔽名单里';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = NOTICE_CLASS + '__btn';
    btn.textContent = '仍然查看这篇文章';
    btn.addEventListener('click', function () {
      body.classList.remove(HIDE_CLASS);
      if (body.style) body.style.removeProperty('display');
      body.removeAttribute(BODY_FLAG);
      if (box.parentNode) box.parentNode.removeChild(box);
      detailState.body = null;
      detailState.notice = null;
    });

    box.appendChild(title);
    box.appendChild(desc);
    box.appendChild(btn);
    return box;
  }

  /** 文章详情页：正文隐藏，改为提示卡片，可手动放行 */
  function handleDetailPage() {
    if (!CONFIG.detailPageNotice) return;
    if (!/^\/p\//i.test(location.pathname)) return;

    const body = document.querySelector('.article-detail, .article-details, #articleId');
    if (!body || body.getAttribute(BODY_FLAG)) return;

    const authorEl = document.querySelector('.side-author__name, .article-detail__author-name');
    if (!authorEl) return;

    const name = authorNameOf(authorEl);
    if (!isBlockedName(name)) return;

    body.setAttribute(BODY_FLAG, '1');
    body.classList.add(HIDE_CLASS);
    if (body.style) body.style.setProperty('display', 'none', 'important');

    const notice = buildNotice(name, body);
    if (body.parentNode) body.parentNode.insertBefore(notice, body);

    detailState.body = body;
    detailState.notice = notice;
  }

  /* ---------------------------- 广告位 ---------------------------- */

  /** 由命中的广告元素决定实际要隐藏的节点 */
  function adTargetOf(el) {
    if (el.hasAttribute('data-feed-card-id')) return el;

    const feedBox = el.closest && el.closest('.feed-masonry__item');
    if (feedBox) return feedBox;

    // 榜单页顶部广告：连外层 h1 一起隐藏，避免留一段空白
    const banner = el.closest && el.closest('.ranking-banner');
    if (banner) return banner;

    return el;
  }

  /** 标记并隐藏单个广告节点；返回是否首次处理 */
  function markAdNode(el) {
    if (!el || el.nodeType !== 1) return false;

    const isNew = !hiddenAds.has(el);
    hiddenAds.add(el);
    el.classList.add(AD_CLASS);
    el.setAttribute(AD_ATTR, '1');

    // 站点可能重写 style 属性，导致内联隐藏失效；按实际可见性补写
    let visible = true;
    try {
      visible = window.getComputedStyle(el).display !== 'none';
    } catch (e) {}
    if (visible && el.style) el.style.setProperty('display', 'none', 'important');

    if (isNew) log('已屏蔽广告位', el);
    return isNew;
  }

  function unmaskAdNode(el) {
    if (!el || el.nodeType !== 1) return;
    el.classList.remove(AD_CLASS);
    el.removeAttribute(AD_ATTR);
    if (el.style) el.style.removeProperty('display');
  }

  /**
   * 屏蔽广告位。
   * 先给 <html> 挂开关属性，用 CSS 兜底隐藏（新节点一进文档即生效）；
   * 再逐个节点标记，便于关闭开关时精确还原。只隐藏不删除，避免打乱站点渲染。
   */
  function applyAdBlock() {
    if (!state.blockAds) return;
    const html = document.documentElement;
    if (!html) return;

    if (html.getAttribute(ADS_ON_ATTR) !== '1') html.setAttribute(ADS_ON_ATTR, '1');

    for (let i = 0; i < AD_SELECTORS.length; i++) {
      let nodes;
      try {
        nodes = document.querySelectorAll(AD_SELECTORS[i]);
      } catch (e) {
        continue;
      }
      for (let j = 0; j < nodes.length; j++) {
        markAdNode(adTargetOf(nodes[j]));
      }
    }

    // 兜底：卡片标识改名后，只要瀑布流格子里装的是轮播/横幅组件，同样按广告处理
    let boxes;
    try {
      boxes = document.querySelectorAll('.feed-masonry__item');
    } catch (e) {
      boxes = [];
    }
    for (let i = 0; i < boxes.length; i++) {
      const box = boxes[i];
      if (box.querySelector('.feed-article-card') || box.querySelector('a[href*="/p/"]')) continue;
      if (box.querySelector('.feed-banner-card, [class*="banner-card"], [class*="carousel"]')) {
        markAdNode(box);
      }
    }
  }

  /** 还原所有广告位 */
  function restoreAds() {
    if (document.documentElement) document.documentElement.removeAttribute(ADS_ON_ATTR);

    hiddenAds.forEach(function (el) {
      try {
        unmaskAdNode(el);
      } catch (e) {}
    });
    hiddenAds.clear();

    // 兜底清理：重渲染后可能残留带标记但不在集合里的节点
    let stray;
    try {
      stray = document.querySelectorAll('.' + AD_CLASS + ', [' + AD_ATTR + ']');
    } catch (e) {
      stray = [];
    }
    for (let i = 0; i < stray.length; i++) unmaskAdNode(stray[i]);
  }

  /* ---------------------------- 扫描调度 ---------------------------- */

  function scan(root) {
    ensureLegacyEntry();
    applyAdBlock();
    if (!state.enabled) return;
    if (!document.body) return;

    handleDetailPage();

    const scope = root && root.nodeType === 1 ? root : document;
    let nodes;
    try {
      nodes = scope.querySelectorAll(AUTHOR_SELECTOR);
    } catch (e) {
      return;
    }
    for (let i = 0; i < nodes.length; i++) {
      try {
        checkAuthorEl(nodes[i]);
      } catch (e) {}
    }
    if (scope !== document && scope.matches && scope.matches(AUTHOR_SELECTOR)) {
      try {
        checkAuthorEl(scope);
      } catch (e) {}
    }

    revalidateCards();
  }

  function scheduleScan(delay) {
    if (scanTimer) return;
    scanTimer = window.setTimeout(function () {
      scanTimer = 0;
      scan(document);
    }, typeof delay === 'number' ? delay : 120);
  }

  /** 监听新增节点；入口被移除时更快补回 */
  function startObserver() {
    const target = document.documentElement;
    if (!target) return;

    const mo = new MutationObserver(function (records) {
      for (let i = 0; i < records.length; i++) {
        const r = records[i];
        if (r.type !== 'childList') continue;

        if (r.removedNodes && r.removedNodes.length) {
          for (let j = 0; j < r.removedNodes.length; j++) {
            const n = r.removedNodes[j];
            if (n.nodeType === 1 && n.hasAttribute && n.hasAttribute(LEGACY_ATTR)) {
              scheduleScan(60);
              return;
            }
          }
        }
        if (r.addedNodes && r.addedNodes.length) {
          scheduleScan(120);
          return;
        }
      }
    });
    mo.observe(target, { childList: true, subtree: true });
  }

  /* ------------------ 左侧导航「旧版社区好文」入口 ------------------ */

  /** 文章图标，跟随 currentColor，悬停与其它入口一起变色 */
  function createLegacyIcon(sampleIcon) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'app-sidebar__nav-icon');
    svg.setAttribute('viewBox', '0 0 28 28');
    svg.setAttribute('width', '28');
    svg.setAttribute('height', '28');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.8');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('aria-hidden', 'true');

    // 复制站点的 data-v 作用域属性，样式才能命中
    if (sampleIcon) {
      for (let i = 0; i < sampleIcon.attributes.length; i++) {
        const a = sampleIcon.attributes[i];
        if (/^data-v-/.test(a.name)) svg.setAttribute(a.name, a.value);
      }
    }

    const rect = document.createElementNS(NS, 'rect');
    rect.setAttribute('x', '4');
    rect.setAttribute('y', '5');
    rect.setAttribute('width', '20');
    rect.setAttribute('height', '18');
    rect.setAttribute('rx', '3');
    svg.appendChild(rect);

    ['M8 10h12', 'M8 14.5h12', 'M8 19h7'].forEach(function (d) {
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', d);
      svg.appendChild(p);
    });
    return svg;
  }

  /** 含「好价」入口的左侧导航；找不到返回 null，不猜位置 */
  function findSidebarNav() {
    const navs = document.querySelectorAll('nav.app-sidebar__nav');
    for (let i = 0; i < navs.length; i++) {
      if (navs[i].querySelector('a[href*="/jingxuan/"]')) return navs[i];
    }
    return null;
  }

  /** Vue 是否已完成水合；未完成时插入节点会被重新渲染覆盖 */
  function isAppMounted() {
    let roots;
    try {
      roots = document.querySelectorAll(APP_ROOT_SELECTOR);
    } catch (e) {
      return true;
    }
    for (let i = 0; i < roots.length; i++) {
      if (roots[i].__vue_app__) return true;
    }
    return false;
  }

  /** 克隆「好价」条目作为入口，保留 class 与 data-v 作用域属性 */
  function buildLegacyNode(template) {
    const node = template.cloneNode(true);
    node.setAttribute(LEGACY_ATTR, '1');
    node.setAttribute('href', CONFIG.legacyEntryHref);
    node.setAttribute('title', CONFIG.legacyEntryLabel);
    node.classList.remove('app-sidebar__nav-item--active');
    node.removeAttribute('aria-current');

    const oldIcon = node.querySelector('.app-sidebar__nav-icon');
    const icon = createLegacyIcon(oldIcon);
    if (oldIcon && oldIcon.parentNode) oldIcon.parentNode.replaceChild(icon, oldIcon);

    let label = node.querySelector('.app-sidebar__nav-label');
    if (!label) {
      const wrap = node.querySelector('.app-sidebar__nav-text') || node;
      label = document.createElement('span');
      label.className = 'app-sidebar__nav-label';
      for (let i = 0; i < wrap.attributes.length; i++) {
        const a = wrap.attributes[i];
        if (/^data-v-/.test(a.name)) label.setAttribute(a.name, a.value);
      }
      wrap.appendChild(label);
    }
    label.textContent = CONFIG.legacyEntryLabel;
    return node;
  }

  /** 入口是否仍完好（链接、文案、自有图标都对） */
  function entryLooksValid(el) {
    if (!el || el.nodeType !== 1 || !el.isConnected) return false;
    if (el.getAttribute('href') !== CONFIG.legacyEntryHref) return false;
    const label = el.querySelector('.app-sidebar__nav-label');
    if (!label || normalize(label.textContent) !== normalize(CONFIG.legacyEntryLabel)) return false;
    return !!el.querySelector('svg.app-sidebar__nav-icon');
  }

  /** 入口被站点改写成它自己的条目时，只摘标记，不删节点 */
  function stripLegacyMarker(el) {
    if (!el || el.nodeType !== 1) return;
    el.removeAttribute(LEGACY_ATTR);
    if (el.getAttribute('title') === CONFIG.legacyEntryLabel) el.removeAttribute('title');
  }

  function currentLegacyEntry() {
    if (entryLooksValid(legacyEntryEl)) return legacyEntryEl;
    const marked = document.querySelectorAll('[' + LEGACY_ATTR + ']');
    for (let i = 0; i < marked.length; i++) {
      if (entryLooksValid(marked[i])) return marked[i];
    }
    return null;
  }

  /** 插入后复查几次，被改写就补回 */
  function verifyLegacyEntrySoon() {
    if (legacyVerifyRounds >= 6) return;
    legacyVerifyRounds++;
    window.setTimeout(function () {
      if (!state.showLegacy) return;
      if (currentLegacyEntry()) {
        legacyVerifyRounds = 0;
        return;
      }
      ensureLegacyEntry();
    }, 300 * legacyVerifyRounds);
  }

  /** 保证入口存在且紧跟「好价」；重复调用安全 */
  function ensureLegacyEntry() {
    if (!state.showLegacy) return;
    if (!document.body) return;

    const nav = findSidebarNav();
    if (!nav) return;

    // 去重：有效的最多留一个，无效的只摘标记
    let valid = null;
    const marked = document.querySelectorAll('[' + LEGACY_ATTR + ']');
    for (let i = 0; i < marked.length; i++) {
      const el = marked[i];
      if (entryLooksValid(el)) {
        if (!valid) {
          valid = el;
        } else if (el.parentNode) {
          el.parentNode.removeChild(el);
        }
      } else {
        stripLegacyMarker(el);
      }
    }
    legacyEntryEl = valid;

    // 水合未完成时延迟插入（非常规页面超时后照常插入）
    if (!valid && !isAppMounted() && Date.now() - scriptStart < MOUNT_FALLBACK_MS) {
      window.setTimeout(ensureLegacyEntry, 250);
      return;
    }

    const template = nav.querySelector('a[href*="/jingxuan/"]');
    if (!template) return;

    if (valid) {
      if (valid.parentElement !== nav || valid.previousElementSibling !== template) {
        try {
          template.insertAdjacentElement('afterend', valid);
        } catch (e) {}
      }
      return;
    }

    const node = buildLegacyNode(template);
    template.insertAdjacentElement('afterend', node);
    legacyEntryEl = node;
    verifyLegacyEntrySoon();
  }

  function removeLegacyEntry() {
    const marked = document.querySelectorAll('[' + LEGACY_ATTR + ']');
    for (let i = 0; i < marked.length; i++) {
      if (marked[i].parentNode) marked[i].parentNode.removeChild(marked[i]);
    }
    legacyEntryEl = null;
    legacyVerifyRounds = 0;
  }

  /* ---------------------------- 菜单 ---------------------------- */

  function menuLabel() {
    return (state.enabled ? '☑ ' : '☐ ') + '屏蔽 AI 文章（' + CONFIG.blockedAuthors.join('、') + '）：' +
      (state.enabled ? '已开启' : '已关闭');
  }

  function legacyMenuLabel() {
    return (state.showLegacy ? '☑ ' : '☐ ') + '显示旧版社区好文入口：' +
      (state.showLegacy ? '已开启' : '已关闭');
  }

  function adsMenuLabel() {
    return (state.blockAds ? '☑ ' : '☐ ') + '屏蔽广告：' +
      (state.blockAds ? '已开启' : '已关闭');
  }

  function refreshMenus() {
    if (typeof GM_registerMenuCommand !== 'function') return;
    if (typeof GM_unregisterMenuCommand === 'function') {
      for (let i = 0; i < menuIds.length; i++) {
        try {
          GM_unregisterMenuCommand(menuIds[i]);
        } catch (e) {}
      }
    }
    menuIds = [];
    try {
      menuIds.push(GM_registerMenuCommand(menuLabel(), function () {
        setEnabled(!state.enabled);
      }));
      menuIds.push(GM_registerMenuCommand(legacyMenuLabel(), function () {
        setShowLegacy(!state.showLegacy);
      }));
      menuIds.push(GM_registerMenuCommand(adsMenuLabel(), function () {
        setBlockAds(!state.blockAds);
      }));
    } catch (e) {}
  }

  function setShowLegacy(next) {
    state.showLegacy = !!next;
    storage.set(STORE_KEY_LEGACY, state.showLegacy);
    if (state.showLegacy) {
      ensureLegacyEntry();
      toast('已显示旧版社区好文入口');
    } else {
      removeLegacyEntry();
      toast('已隐藏旧版社区好文入口');
    }
    refreshMenus();
  }

  function setEnabled(next) {
    state.enabled = !!next;
    storage.set(STORE_KEY_ENABLED, state.enabled);
    if (state.enabled) {
      scan(document);
      toast('已开启：屏蔽 AI 文章');
    } else {
      restoreAll();
      toast('已关闭：不再屏蔽 AI 文章');
    }
    refreshMenus();
  }

  function setBlockAds(next) {
    state.blockAds = !!next;
    storage.set(STORE_KEY_ADS, state.blockAds);
    if (state.blockAds) {
      applyAdBlock();
      toast('已开启：屏蔽广告');
    } else {
      restoreAds();
      toast('已关闭：不再屏蔽广告');
    }
    refreshMenus();
  }

  /* ---------------------------- 启动 ---------------------------- */

  /** 遮罩上的点击在 document 捕获阶段拦截，防止站点的事件委托绕过遮罩跳转 */
  function installMaskClickGuard() {
    if (maskGuardInstalled) return;
    maskGuardInstalled = true;

    function guard(ev) {
      const t = ev.target;
      if (!t || !t.closest) return;
      if (!t.closest('.' + MASK_NODE)) return;
      if (t.closest('.' + MASK_NODE + '__badge')) return;
      ev.preventDefault();
      ev.stopPropagation();
      if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
    }

    document.addEventListener('click', guard, true);
    document.addEventListener('auxclick', guard, true);
  }

  function init() {
    injectStyle();
    installMaskClickGuard();
    refreshMenus();
    startObserver();
    scan(document);
    window.setTimeout(function () { scan(document); }, 600);
    window.setTimeout(function () { scan(document); }, 2000);
    window.addEventListener('load', function () { scan(document); });
    window.addEventListener('pageshow', function () { scan(document); });

    // 兜底轮询：应对站内路由切换与组件重渲染
    window.setInterval(function () {
      if (document.visibilityState === 'hidden') return;
      scan(document);
    }, 3000);
  }

  if (document.readyState === 'loading') {
    injectStyle();
    installMaskClickGuard();
    try {
      if (state.blockAds && document.documentElement) {
        document.documentElement.setAttribute(ADS_ON_ATTR, '1');
      }
    } catch (e) {}
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
