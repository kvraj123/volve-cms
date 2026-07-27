module.exports = ({ env }) => {
  const plugins = {};

  // --- Media library on S3 (only when AWS env vars are set; else local disk) ---
  if (env('AWS_BUCKET') && env('AWS_ACCESS_KEY_ID')) {
    plugins.upload = {
      config: {
        provider: 'aws-s3',
        providerOptions: {
          baseUrl: env('AWS_CDN_URL'), // optional CloudFront URL; else the S3 URL is used
          s3Options: {
            region: env('AWS_REGION', 'ap-south-1'),
            credentials: {
              accessKeyId: env('AWS_ACCESS_KEY_ID'),
              secretAccessKey: env('AWS_SECRET_ACCESS_KEY'),
            },
            params: { ACL: env('AWS_ACL', 'public-read'), Bucket: env('AWS_BUCKET') },
          },
        },
        actionOptions: { upload: {}, uploadStream: {}, delete: {} },
      },
    };
  }

  // --- Transactional email via SMTP (only when SMTP host + password are set) ---
  // Uses GoDaddy Professional Email for Karan@myvolve.com.
  if (env('SMTP_HOST') && env('SMTP_PASSWORD')) {
    plugins.email = {
      config: {
        provider: 'nodemailer',
        providerOptions: {
          host: env('SMTP_HOST'),
          port: env.int('SMTP_PORT', 465),
          secure: env.bool('SMTP_SECURE', true),
          auth: { user: env('SMTP_USERNAME'), pass: env('SMTP_PASSWORD') },
        },
        settings: {
          defaultFrom: env('EMAIL_FROM', 'Karan@myvolve.com'),
          defaultReplyTo: env('EMAIL_REPLY_TO', 'Karan@myvolve.com'),
        },
      },
    };
  }

  return plugins;
};
