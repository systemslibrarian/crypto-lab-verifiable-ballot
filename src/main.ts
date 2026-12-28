import './style.css';
import { renderIntroPanel } from './ui/introPanel';
import { renderCastPanel } from './ui/castPanel';
import { renderBoardPanel } from './ui/boardPanel';
import { renderAuditPanel } from './ui/auditPanel';
import { renderClashPanel } from './ui/clashPanel';
import { renderWeakFsPanel } from './ui/weakfsPanel';
import { renderScopePanel } from './ui/scopePanel';

type PanelKey = 'intro' | 'cast' | 'board' | 'audit' | 'clash' | 'weakfs' | 'scope' | 'challenge';

const renderers: Record<PanelKey, (root: HTMLElement) => void> = {
  intro: renderIntroPanel,
  cast: renderCastPanel,
  board: renderBoardPanel,
  audit: renderAuditPanel,
  clash: renderClashPanel,
  weakfs: renderWeakFsPanel,
  scope: renderScopePanel,
  challenge: () => {}, // filled below, by its own part of the bundle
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

function wireTabs(): void {
  const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>('.tab-btn'));
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => {
      const key = tab.dataset.panel as PanelKey;
      selectTab(key);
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
        selectTab(tabs[next].dataset.panel as PanelKey);
      }
    });
  });
}

wireTabs();
selectTab('intro');

// The Challenge brings the shared student workspace, which is larger than the rest of the lab, so it
// is loaded after the first panel. A link to #challenge and an old #share= link open its tab.
void import('./student-challenge').then(({ mountVerifiableBallotChallenge }) =>
  mountVerifiableBallotChallenge(document.getElementById('challenge')!, () => selectTab('challenge')),
);
