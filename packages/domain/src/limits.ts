// Size limits several packages share, so each is written once.

// Characters of code, a script or a command line the model may send.
export const max_script_chars = 16_384;

// Default for both the command tool and commands from the composer.
export const default_timeout_seconds = 120;

// Characters of tool or command output kept for the model and for display.
export const max_output_chars = 16_384;

// UTF-8 bytes in a file the tools can change and snapshot for undo.
export const write_bytes = 262_144;

// Maximum size of one image attachment.
export const max_attachment_bytes = 5 * 1024 * 1024;

// Most images one message carries.
export const max_images = 4;

// Template and JSON data for a single view.
export const max_template_bytes = 8 * 1024;
export const max_view_data_bytes = 64 * 1024;
