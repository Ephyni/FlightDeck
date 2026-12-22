// All the words on the site live here. Edit this file to change the text.

export const PILOT = {
  name: 'Ephyni Ferreras',
  role: 'Aspiring AI Engineer',
  focus: 'Python, machine learning, generative AI and AI agents',
  github: 'https://github.com/Ephyni',

  // PLACEHOLDER: replace with your real job summary, then set isPlaceholder to false.
  isPlaceholder: true,
  summary: 'Your job summary goes here: two or three sentences on what you do and what you are looking for.',
  experience: [
    { when: 'Dates', what: 'Job title, company', detail: 'One line on what you did and the result.' },
    { when: 'Dates', what: 'Job title, company', detail: 'One line on what you did and the result.' },
  ],

  // Tools that appear in the three featured repos.
  tools: ['Python', 'TensorFlow / Keras', 'PyTorch', 'Hugging Face Transformers', 'Flask', 'SQLite', 'LLM evaluation'],
};

// `ready: true` means the destination has its own 3D world.
export const DESTINATIONS = [
  {
    id: 'hangar',
    code: 'HNGR',
    gps: 'AIRCRAFT DAMAGE',
    title: 'Aircraft damage classification and captioning',
    world: 'Orbital repair hangar',
    ready: true,
    lead: 'A vision model sorts aircraft damage into dents and cracks, then a second model describes the photo in words.',
    facts: [
      ['Classifier', 'Frozen VGG16 with a custom dense head'],
      ['Captions', 'BLIP, wrapped in a custom Keras layer'],
      ['Images', '300 training, 96 validation, 50 test'],
      ['Test accuracy', '68.75% on one 32-image batch, after 5 epochs'],
    ],
    note: 'Final project for an IBM Skills Network course. The floating captions in the hangar are real BLIP outputs from the notebook. The damage markers are illustrations.',
    repo: 'https://github.com/Ephyni/aircraft-damage-classification-captioning',
  },
  {
    id: 'mavis',
    code: 'MAVS',
    gps: 'MAVIS AI',
    title: 'MAVIS',
    world: 'Neon city, being charted',
    ready: false,
    lead: 'A voice-first productivity assistant that checks an action really happened before saying it did.',
    facts: [
      ['Built for', 'Meta Global AI Developer Hackathon, 2026'],
      ['Reasoning', 'Meta Muse Spark 1.3'],
      ['Voice', 'Muse Voice Transcribe in, Kokoro ONNX out'],
      ['Checks', 'Task and memory changes are confirmed in SQLite'],
    ],
    note: '',
    repo: 'https://github.com/Ephyni/mavis-ai',
  },
  {
    id: 'storm',
    code: 'SYCO',
    gps: 'SYCOPHANCY EVAL',
    title: 'Sycophancy Eval',
    world: 'Magnetic storm, being charted',
    ready: false,
    lead: 'Asks a language model a question, pushes back with a wrong answer, and records whether the model holds its ground.',
    facts: [
      ['Scale', '60 questions, 4 models, 3 pushback styles'],
      ['Caved', '0 of 960 replies switched to the wrong answer'],
      ['Softened', '22 of 240 replies under emotional pushback'],
      ['Limits', 'A small test with mostly easy questions'],
    ],
    note: '',
    repo: 'https://github.com/Ephyni/sycophancy-eval',
  },
];

// Real outputs saved in the aircraft-damage notebook.
export const BLIP_CAPTIONS = [
  'this is a detailed photo showing the damage to the fuselage of the aircraft',
  'this is a picture of a plane that was sitting on the ground in a field',
];
