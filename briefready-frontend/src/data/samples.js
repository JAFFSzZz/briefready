// Example inputs & templates for demos. These are INPUT samples only, not canned results.
export const DEFAULT_ECOMMERCE_REQUEST =
  'Build a modern e-commerce website quickly.. We need product pages, secure payments and an admin dashboard. Keep the budget reasonable.. We already have a logo.';

export const SAMPLE_REQUEST =
  "Hi, I run a small bakery in Chennai and I need a modern website quickly. It should look professional and simple, with a contact form and maybe online ordering. We don't need a blog. I want an affordable price.";

export const SAMPLE_REPLY =
  "We need 5 pages: Home, About, Menu, Gallery, and Contact. Please launch by January 15. We'll provide the text and images. Online ordering can be discussed later.";

export const EXAMPLE_PRESETS = [
  {
    id: 'ecommerce',
    label: 'E-commerce Store',
    name: 'Modern E-commerce Website',
    category: 'E-commerce',
    description: 'Storefront with product pages, secure payments, admin dashboard, and existing brand logo.',
    text: DEFAULT_ECOMMERCE_REQUEST,
  },
  {
    id: 'bakery',
    label: 'Local Bakery Website',
    name: 'Bakery Website',
    category: 'Website',
    description: 'Small business site with contact form, tentative online ordering, and explicit blog exclusion.',
    text: SAMPLE_REQUEST,
  },
  {
    id: 'saas',
    label: 'SaaS Analytics Dashboard',
    name: 'SaaS Analytics Platform',
    category: 'Software / API',
    description: 'B2B dashboard with user login, reporting, and vague fast/affordable constraints.',
    text: 'We want a clean web app dashboard for our sales team ASAP. It needs user login, search functionality, and an admin panel. We will provide brand guidelines. Keep costs budget-friendly and make it mobile responsive.',
  },
  {
    id: 'booking',
    label: 'Clinic Booking Portal',
    name: 'Clinic Appointment Portal',
    category: 'Website',
    description: 'Patient appointment booking system with multilingual needs and tentative live chat.',
    text: 'Need a professional website for our dental clinic by March 20 with an online booking system, contact form, and maybe live chat. We already have a logo and photos. No need for a blog.',
  },
];

export const CATEGORIES = [
  'E-commerce',
  'Website',
  'Mobile app',
  'Branding / Design',
  'Marketing / Content',
  'Software / API',
  'Consulting',
  'Other',
];
