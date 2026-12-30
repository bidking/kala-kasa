<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class RestaurantSetting extends Model
{
    protected $fillable = ['key', 'value', 'type', 'description'];

    public static function getValue(string $key, mixed $default = null): mixed
    {
        $row = static::query()->where('key', $key)->first();
        if (! $row) {
            return $default;
        }

        return match ($row->type) {
            'decimal', 'float' => (float) $row->value,
            'integer' => (int) $row->value,
            'boolean' => filter_var($row->value, FILTER_VALIDATE_BOOLEAN),
            'json' => json_decode((string) $row->value, true),
            default => $row->value,
        };
    }

    public static function setValue(string $key, mixed $value, string $type = 'string', ?string $description = null): self
    {
        $encoded = $type === 'json' ? json_encode($value) : (is_bool($value) ? ($value ? 'true' : 'false') : (string) $value);

        return static::query()->updateOrCreate(
            ['key' => $key],
            array_filter([
                'value' => $encoded,
                'type' => $type,
                'description' => $description,
            ], fn ($v) => $v !== null)
        );
    }
}
