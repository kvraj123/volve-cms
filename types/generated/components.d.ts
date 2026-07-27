import type { Schema, Struct } from '@strapi/strapi';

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
      'service.offering': ServiceOffering;
      'service.plan': ServicePlan;
    }
  }
}
