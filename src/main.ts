import './style.css';
import { renderIntroPanel } from './ui/introPanel';
import { renderCastPanel } from './ui/castPanel';
import { renderBoardPanel } from './ui/boardPanel';
import { renderAuditPanel } from './ui/auditPanel';
import { renderClashPanel } from './ui/clashPanel';
import { renderWeakFsPanel } from './ui/weakfsPanel';
import { renderScopePanel } from './ui/scopePanel';

type PanelKey = 'intro' | 'cast' | 'board' | 'audit' | 'clash' | 'weakfs' | 'scope' | 'challenge';

/** Links that open the Challenge tab. The last two are older names for the same panel. */
const CHALLENGE_LINKS = new Set(['#challenge', '#student-adversary', '#attack-challenge']);
const challengeRoot = document.getElementById('challenge') as HTMLElement;
let challengeLoad: Promise<void> | null = null;

/**
 * The Challenge brings the shared Python workspace, which is larger than the rest of the lab. It
 * loads only when its tab first opens. If the file cannot be loaded, the tab says so.
 */
function loadChallenge(): Promise<void> {
  challengeLoad ??= import('./student-challenge').then(
    ({ mountVerifiableBallotChallenge }) => mountVerifiableBallotChallenge(challengeRoot),
    () => {
      const alert = document.createElement('p');
      alert.className = 'challenge-load-error';
      alert.setAttribute('role', 'alert');
      alert.textContent = 'The Challenge could not be loaded. Check your connection, then reload the page.';
      challengeRoot.replaceChildren(alert);
    },
  );
  return challengeLoad;
}

const renderers: Record<PanelKey, (root: HTMLElement) => void> = {
  intro: renderIntroPanel,
  cast: renderCastPanel,
  board: renderBoardPanel,
  audit: renderAuditPanel,
  clash: renderClashPanel,
  weakfs: renderWeakFsPanel,
  scope: renderScopePanel,
  challenge: () => void loadChallenge(),
};
const rendered = new Set<PanelKey>();

function panelEl(key: PanelKey): HTMLElement {
  return document.getElementById(`panel-${key}`) as HTMLElement;
}

function ensureRendered(key: PanelKey): void {
  if (rendered.has(key)) return;
  renderers[key](panelEl(key));
  rendered.add(key);
}

function selectTab(key: PanelKey): void {
  const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>('.tab-btn'));
  for (const tab of tabs) {
    const isActive = tab.dataset.panel === key;
    tab.setAttribute('aria-selected', String(isActive));
    tab.tabIndex = isActive ? 0 : -1;
    tab.classList.toggle('active', isActive);
    panelEl(tab.dataset.panel as PanelKey).hidden = !isActive;
  }
  ensureRendered(key);
}

/** A tab opened by hand: the Challenge puts #challenge in the address, and any other tab takes it out. */
function selectTabByHand(key: PanelKey): void {
  const page = `${location.pathname}${location.search}`;
  if (key === 'challenge') {
    if (location.hash !== '#challenge') history.replaceState(null, '', `${page}#challenge`);
  } else if (CHALLENGE_LINKS.has(location.hash) || location.hash.startsWith('#share=')) {
    history.replaceState(null, '', page);
  }
  selectTab(key);
}

/** Open the Challenge tab for its own link, an older one or a shared program, and go to it when it is drawn. */
function openChallengeFromAddress(): void {
  const shared = location.hash.startsWith('#share=');
  if (!shared && !CHALLENGE_LINKS.has(location.hash)) return;
  if (!shared && location.hash !== '#challenge') {
    history.replaceState(null, '', `${location.pathname}${location.search}#challenge`);
  }
  selectTab('challenge');
  void loadChallenge().then(() => challengeRoot.scrollIntoView({ block: 'start' }));
}

function wireTabs(): void {
  const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>('.tab-btn'));
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => {
      const key = tab.dataset.panel as PanelKey;
      selectTabByHand(key);
      // Bring the panel's top to just under the sticky top bar (.panel has the
      // scroll-margin-top that clears it).
      panelEl(key).scrollIntoView({ block: 'start' });
    });
    // Roving-tabindex arrow-key navigation across the tablist (WAI-ARIA pattern).
    tab.addEventListener('keydown', (e) => {
      let next = -1;
      if (e.key === 'ArrowRight') next = (i + 1) % tabs.length;
      else if (e.key === 'ArrowLeft') next = (i - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = tabs.length - 1;
      if (next >= 0) {
        e.preventDefault();
        tabs[next].focus();
        selectTabByHand(tabs[next].dataset.panel as PanelKey);
      }
    });
  });
}

wireTabs();
selectTab('intro');
openChallengeFromAddress();
window.addEventListener('hashchange', openChallengeFromAddress);
// A click on the callout while the address already ends in #challenge fires no hashchange.
document.querySelector('.challenge-callout a')?.addEventListener('click', () => {
  if (location.hash === '#challenge') queueMicrotask(openChallengeFromAddress);
});
