import VolveLogo from './extensions/volve-logo.svg';
import VolveIcon from './extensions/volve-icon.svg';
import WidgetIcon from './components/WidgetIcon';
import ImageIcon from './components/ImageIcon';

export default {
  config: {
    // Logos — login screen + left sidebar
    auth: { logo: VolveLogo },
    menu: { logo: VolveLogo },
    // Browser-tab favicon
    head: { favicon: VolveIcon },
    // Rebrand text (browser tab title, sidebar name, login screen)
    translations: {
      en: {
        'app.components.LeftMenu.navbrand.title': 'Volve',
        'app.components.LeftMenu.navbrand.workplace': 'Dance Studio',
        'Auth.form.welcome.title': 'Welcome to Volve',
        'Auth.form.welcome.subtitle': 'Log in to the Volve admin',
        'HomePage.head.title': 'Volve Admin',
        'Settings.application.strapiVersion': 'Volve CMS',
      },
    },
    // Trim clutter
    tutorials: false,
    notifications: { releases: false },
  },
  /**
   * The registration APIs live HERE, not in bootstrap().
   *
   * `register(app)` receives the full StrapiApp — `customFields`, `widgets`,
   * `router`, `rbac`, the lot. `bootstrap(app)` receives a much smaller facade
   * with only `addComponents, addFields, addMenuLink, addReducers,
   * addSettingsLink, addSettingsLinks, getPlugin, registerHook`. Calling
   * `app.customFields.register(...)` there throws "Cannot read properties of
   * undefined" during admin boot, which white-screens the whole panel.
   * (CLAUDE.md gotcha #17.)
   */
  register(app) {
    // The `global::image-url` custom field — the plain-string URL that pairs
    // with each media field. Replaces the bare text input with a thumbnail
    // preview + "Remove image" button. Registered server-side in
    // `src/index.js` register(); the pair must match or the admin silently
    // falls back to a plain input.
    app.customFields.register({
      name: 'image-url',
      type: 'string',
      icon: ImageIcon,
      intlLabel: { id: 'volve.imageUrl.label', defaultMessage: 'Image URL' },
      intlDescription: {
        id: 'volve.imageUrl.description',
        defaultMessage: 'Auto-filled from the media field above. Preview + remove.',
      },
      components: {
        Input: async () => import('./components/ImageUrlInput'),
      },
    });

    // Homepage analytics widget (bookings / revenue / customers).
    // Caught rather than guarded: a silent `if (app.widgets)` check is how this
    // spent a long time never rendering at all. Log loudly, but don't take the
    // admin down if a Strapi upgrade moves the API.
    try {
      app.widgets.register({
        id: 'volve-bookings',
        icon: WidgetIcon,
        title: { id: 'volve.bookings.title', defaultMessage: 'Bookings & Customers' },
        component: async () => (await import('./components/StatsWidget')).default,
      });
    } catch (e) {
      console.error('[volve] widget registration failed — check the Strapi widgets API', e);
    }
  },

  bootstrap() {
    // DOM-level tweaks only. Anything that registers with the admin belongs in
    // register() above, where the full app instance is available.

    // Strapi CE doesn't expose the admin tab title/favicon via config, so set them directly.
    const applyBrand = () => {
      if (document.title !== 'Volve Admin') document.title = 'Volve Admin';
      let link = document.querySelector("link[rel~='icon']");
      if (!link) { link = document.createElement('link'); link.rel = 'icon'; document.head.appendChild(link); }
      if (link.getAttribute('href') !== VolveIcon) { link.type = 'image/svg+xml'; link.href = VolveIcon; }
    };
    applyBrand();
    // Strapi rewrites the title on route changes — keep re-applying.
    setInterval(applyBrand, 1000);

    // Hide the Media Library + Marketplace links from the left sidebar.
    const hideNav = document.createElement('style');
    hideNav.textContent = `
      nav a[href*="/plugins/upload"],
      nav a[href*="/marketplace"] { display: none !important; }
    `;
    document.head.appendChild(hideNav);
  },
};
