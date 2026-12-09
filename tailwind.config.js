import frappeUIPreset, { content as frappeUIContent } from 'frappe-ui/tailwind'

export default {
  presets: [frappeUIPreset],
  theme: {
    extend: {
      backgroundColor: {
        'surface-gray-0': 'var(--surface-gray-0)',
        ...Object.fromEntries(['1', '1.5', '2', '3', '4', '5', '6', '7', '8', '9'].map((step) => [`outline-gray-${step}`, `var(--outline-gray-${step.replace('.', '-')})`])),
      },
      borderColor: {
        'outline-gray-1.5': 'var(--outline-gray-1-5)',
      },
    },
  },
  content: [
    `${process.env.MOCKUP_DIR}/**/*.{vue,js}`,
    `${process.cwd()}/mockups/dialogs-kit/**/*.vue`,
    ...frappeUIContent,
    // EXTRA_CONTENT: comma-separated globs, e.g. a local frappe-ui checkout's src
    ...(process.env.EXTRA_CONTENT ? process.env.EXTRA_CONTENT.split(',') : []),
    ...(process.env.MOCKUP_ALIAS_CONTENT ? process.env.MOCKUP_ALIAS_CONTENT.split('\n') : []),
  ],
}
