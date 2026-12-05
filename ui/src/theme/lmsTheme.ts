import {defineTheme} from '@astryxdesign/core/theme';

// Satu tema untuk seluruh side panel: Inter (bobot 400 dan 500 saja), warna yang diambil dari LMS
// (merah #A12520, latar #F5F9FD, teks slate #4C5A73), dan gerak hover/klik yang pendek.
// Tidak ada gaya per halaman.
const move = 'var(--duration-fast) var(--ease-standard)';

export const lmsTheme = defineTheme({
  name: 'lms',

  color: {accent: ['#A12520', '#F0847C'], neutralStyle: 'cool', contrast: 'standard'},

  typography: {
    scale: {base: 14, ratio: 1.2},
    body: {family: 'Inter', fallbacks: 'system-ui, -apple-system, "Segoe UI", sans-serif'},
    heading: {weight: 'medium'},
  },

  radius: {base: 6, multiplier: 1},

  motion: {tempo: 0.85, character: 'crisp'},

  tokens: {
    // Bobot tertinggi yang dipakai di mana pun adalah medium (500).
    '--font-weight-semibold': '500',
    '--font-weight-bold': '500',

    // Warna LMS (terbaca dari halaman LMS), pasangan [terang, gelap].
    '--color-accent': ['#A12520', '#F0847C'],
    '--color-on-accent': ['#FFFFFF', '#2A0E0C'],
    '--color-background-body': ['#F5F9FD', '#101319'],
    '--color-text-primary': ['#4C5A73', '#E3E8F2'],
    '--color-text-secondary': ['#6A737B', '#A3AEC2'],
    '--focus-outline-color': 'var(--color-accent)',
  },

  components: {
    button: {
      base: {
        borderRadius: 'var(--radius-full)',
        transition: `transform ${move}, box-shadow ${move}`,
        ':hover': {transform: 'translateY(-1px)'},
        ':active': {transform: 'translateY(0) scale(0.98)'},
      },
    },
    'toggle-button': {
      base: {
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'var(--color-border-control)',
        transition: `transform ${move}`,
        ':hover': {transform: 'translateY(-1px)'},
        ':active': {transform: 'scale(0.97)'},
      },
    },
    token: {
      base: {
        transition: `transform ${move}`,
        ':hover': {transform: 'translateY(-1px)'},
        ':active': {transform: 'scale(0.97)'},
      },
    },
  },

  adaptations: {
    rules: [
      {
        when: {motion: 'reduce'},
        value: {
          components: {
            button: {base: {':hover': {transform: 'none'}, ':active': {transform: 'none'}}},
            'toggle-button': {base: {':hover': {transform: 'none'}, ':active': {transform: 'none'}}},
            token: {base: {':hover': {transform: 'none'}, ':active': {transform: 'none'}}},
          },
        },
      },
    ],
  },
});
