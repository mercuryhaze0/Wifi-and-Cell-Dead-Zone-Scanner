import { select, selectAll } from './dom.js';

const PAGE_SUBTITLES = {
  coverage: 'Two networks. One campus. A clearer view of the gaps.',
  survey: 'A simulated field pipeline, ready for real collectors.',
  data: 'Inspect, export and fuse your demonstration readings.',
  roadmap: 'A clear home for every future integration.',
};

export function bindNavigation() {
  selectAll('[data-view]').forEach((button) => {
    button.onclick = () => {
      const viewId = button.dataset.view;
      selectAll('[data-view]').forEach((item) => item.classList.toggle('active', item === button));
      selectAll('.view').forEach((view) => { view.hidden = view.id !== viewId; });
      select('#page-title').textContent = button.textContent.trim().slice(1).trim();
      select('#page-subtitle').textContent = PAGE_SUBTITLES[viewId];
    };
  });
}
