<?php

return [
    'is_production' => (bool) env('MIDTRANS_IS_PRODUCTION', false),
    'server_key' => (string) env('MIDTRANS_SERVER_KEY', ''),
    'client_key' => (string) env('MIDTRANS_CLIENT_KEY', ''),
    'signature_key' => (string) env('MIDTRANS_SIGNATURE_KEY', ''),
    'notification_url' => (string) env('MIDTRANS_NOTIFICATION_URL', ''),
    'expiry_minutes' => (int) env('MIDTRANS_EXPIRY_MINUTES', 15),
    'enabled_qris_channels' => ['other_qris', 'gopay'],
];
