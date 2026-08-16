import type { Schema, Struct } from '@strapi/strapi';

export interface HomeFeatureItem extends Struct.ComponentSchema {
  collectionName: 'components_home_feature_items';
  info: {
    description: 'An icon + title + one-liner. Used for both the Pillars strip and the Values grid on the home page.';
    displayName: 'Feature Item';
    icon: 'star';
  };
  attributes: {
    icon: Schema.Attribute.Enumeration<
      [
        'arts',
        'movement',
        'community',
        'transformation',
        'instructors',
        'holistic',
        'inclusive',
      ]
    > &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'arts'>;
    text: Schema.Attribute.String;
    title: Schema.Attribute.String & Schema.Attribute.Required;
  };
}

export interface HomeStat extends Struct.ComponentSchema {
  collectionName: 'components_home_stats';
  info: {
    description: 'One figure in the home page stats strip, e.g. "10K+" / "Lives Moved"';
    displayName: 'Stat';
    icon: 'chartBubble';
  };
  attributes: {
    label: Schema.Attribute.String & Schema.Attribute.Required;
    value: Schema.Attribute.String & Schema.Attribute.Required;
  };
}

export interface ServiceOffering extends Struct.ComponentSchema {
  collectionName: 'components_service_offerings';
  info: {
    description: 'One offering within a service (title + description)';
    displayName: 'Offering';
    icon: 'star';
  };
  attributes: {
    description: Schema.Attribute.Text;
    icon: Schema.Attribute.String;
    title: Schema.Attribute.String & Schema.Attribute.Required;
  };
}

export interface ServicePlan extends Struct.ComponentSchema {
  collectionName: 'components_service_plans';
  info: {
    description: 'A pricing plan (name, price, features)';
    displayName: 'Plan';
    icon: 'coin';
  };
  attributes: {
    features: Schema.Attribute.Text;
    highlighted: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>;
    name: Schema.Attribute.String & Schema.Attribute.Required;
    period: Schema.Attribute.String;
    price: Schema.Attribute.Integer;
  };
}

declare module '@strapi/strapi' {
  export module Public {
    export interface ComponentSchemas {
      'home.feature-item': HomeFeatureItem;
      'home.stat': HomeStat;
      'service.offering': ServiceOffering;
      'service.plan': ServicePlan;
    }
  }
}
