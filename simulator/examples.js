export const examples = [
  ['Error recovery', 'alert', 'region', 1024, 'Image loading blocks setup', 'The only region fails. Plan still asks for an image build that cannot be selected.', 1],
  ['Fit', 'memory', 'region', 320, 'Memory has too little room', 'At 320px the Memory label needs 55px in a 51px cell. Drag the edge to see how the resource grid adapts.'],
  ['Fit', 'region', 'region', 1024, 'Region name is truncated', 'The single location uses one narrow grid cell while the rest of the row is empty.'],
  ['Forms', 'create', 'region', 1440, 'Create server stays disabled', 'The summary shows a disabled action. The reason and the recovery step are in the image section across the page.'],
  ['Hierarchy', 'summary', 'region', 390, 'Summary comes before Name', 'The phone layout places the disabled action above the fields. Check the initial scroll position and where focus lands.'],
  ['Accessibility', 'retry', 'retry', 390, 'Where does focus go after retry?', 'Focus Retry images and press Enter. Check the focus destination as the catalog reloads.'],
  ['Accessibility', 'images', 'normal', 1280, 'Image choices take three Tab stops', 'Use Tab and the arrow keys inside the image group to test keyboard selection.'],
  ['Forms', 'name', 'edge', 390, 'Long names stop at 60 characters', 'Try adding a suffix to the filled name. The field has a limit without a visible counter.'],
].map(([check, anchor, state, width, title, measure, priority = 2]) => ({
  check, title, measure, priority,
  tags: anchor === 'name' ? ['frappe-ui'] : [],
  preview: { anchor, state, width, theme: 'light' },
}))
