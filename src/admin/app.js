import VolveLogo from './extensions/volve-logo.svg';
import VolveIcon from './extensions/volve-icon.svg';
import WidgetIcon from './components/WidgetIcon';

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
  bootstrap(app) {
    // Homepage analytics widget (bookings / revenue / customers).
    // Guarded: if the widget API isn't present in this Strapi version, it no-ops
    // instead of breaking the admin.
    try {
      if (app && app.widgets && typeof app.widgets.register === 'function') {
        app.widgets.register({
          id: 'volve-bookings',
          icon: WidgetIcon,
          title: { id: 'volve.bookings.title', defaultMessage: 'Bookings & Customers' },
          component: async () => (await import('./components/StatsWidget')).default,
        });
      }
    } catch (e) {
      // widget API differs — ignore
    }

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
