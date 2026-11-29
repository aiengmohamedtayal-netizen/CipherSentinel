path = r'd:\CRYPT\src\utils\crypto.ts'

with open(path, 'r', encoding='utf-8') as f:
    content = f.read()

old = "// Convert Base64 to Uint8Array\nexport function base64ToBytes(base64: string): Uint8Array {\n  const clean = base64.replace(/-----[^\\n]+-----|\\s/g, '');\n  const binary = window.atob(clean);\n  const bytes = new Uint8Array(binary.length);\n  for (let i = 0; i < binary.length; i++) {\n    bytes[i] = binary.charCodeAt(i);\n  }\n  return bytes;\n}"

new = """// Convert Base64 to Uint8Array
export function base64ToBytes(base64: string): Uint8Array {
  // Strip PEM headers and whitespace before decoding
  const clean = base64.replace(/-----[^\\n]+-----/g, '').replace(/\\s/g, '');
  if (!clean) {
    throw new Error('Input is empty. Provide a valid Base64-encoded key or ciphertext.');
  }
  // Validate that all characters are valid Base64 before calling atob
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(clean)) {
    throw new Error(
      'Invalid input: not valid Base64. If you have a hex string, convert it to Base64 first, or use a sample from the page.'
    );
  }
  let binary: string;
  try {
    binary = window.atob(clean);
  } catch {
    throw new Error('Input could not be decoded as Base64. Ensure the value is a valid Base64-encoded key or ciphertext.');
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}"""

if old in content:
    updated = content.replace(old, new, 1)
    with open(path, 'w', encoding='utf-8') as f:
        f.write(updated)
    print("SUCCESS: base64ToBytes patched.")
else:
    print("ERROR: old snippet not found in file!")
    print("---ACTUAL---")
    start = content.find('// Convert Base64 to Uint8Array')
    print(repr(content[start:start+350]))
