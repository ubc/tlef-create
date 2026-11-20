import { arScavengerOwnedFixture } from './arScavengerOwnedFixture.js';
export function arScavengerLinkFixture(url = 'https://example.test/lesson?first=1&amp;second=2') {
  const f = arScavengerOwnedFixture(), marker = f.source.parameters.markers[3];
  marker.actionType = 'h5p'; delete marker.model;
  marker.interaction = { interaction: { library: 'H5P.Link 1.3', params: {
    title: 'Teacher resource &amp; 中文', linkWidget: { protocol: 'other', url }
  }, subContentId: '21000000-0000-4000-8000-000000000004', metadata: { title: 'Teacher link', license: 'CC0 1.0' } } };
  f.files.delete('models/triangle.glb'); return f;
}
