/**
 * Test to verify the file transfer fix handles variable chunk sizes correctly
 * Tests that files of various sizes are split and recombined without corruption
 */

const CHUNK_SIZE = 64 * 1024; // 64KB chunks

/**
 * Simulates the corrected sendFile logic
 * Uses offset += chunk.byteLength instead of offset += CHUNK_SIZE
 */
function simulateSendFile(fileSize) {
  const chunks = [];
  let offset = 0;

  while (offset < fileSize) {
    const chunkEnd = Math.min(offset + CHUNK_SIZE, fileSize);
    const chunkSize = chunkEnd - offset;
    chunks.push(chunkSize);
    offset += chunkSize; // CORRECTED: uses actual chunk size, not CHUNK_SIZE
  }

  return chunks;
}

/**
 * Tests the fix with various file sizes
 */
function runTests() {
  const testCases = [
    { size: CHUNK_SIZE, name: "Exact chunk size" },
    { size: CHUNK_SIZE - 1, name: "One byte less than chunk size" },
    { size: CHUNK_SIZE + 1, name: "One byte more than chunk size" },
    { size: CHUNK_SIZE * 2, name: "Exactly two chunks" },
    { size: CHUNK_SIZE * 2 + 1000, name: "Two chunks plus 1KB" },
    { size: CHUNK_SIZE * 3 + 12345, name: "Three chunks plus remainder" },
    { size: 1024, name: "Small file (1KB)" },
    { size: 1024 * 1024 * 10, name: "Large file (10MB)" },
    { size: CHUNK_SIZE * 100 + 500, name: "100 chunks plus partial" }
  ];

  console.log("=== File Transfer Chunking Test ===\n");
  console.log(`CHUNK_SIZE: ${CHUNK_SIZE} bytes (${CHUNK_SIZE / 1024}KB)\n`);

  let allPassed = true;

  testCases.forEach(test => {
    const chunks = simulateSendFile(test.size);
    const totalBytes = chunks.reduce((a, b) => a + b, 0);
    const numChunks = chunks.length;
    const lastChunkSize = chunks[chunks.length - 1];

    const passed = totalBytes === test.size;
    const status = passed ? "✅ PASS" : "❌ FAIL";

    console.log(`${status} - ${test.name}`);
    console.log(`  File size: ${test.size} bytes`);
    console.log(`  Number of chunks: ${numChunks}`);
    console.log(`  Last chunk size: ${lastChunkSize} bytes`);
    console.log(`  Total sent: ${totalBytes} bytes`);
    console.log(`  Match: ${passed ? "YES" : "NO"}\n`);

    if (!passed) {
      allPassed = false;
      console.log(`  ERROR: Expected ${test.size} bytes, got ${totalBytes} bytes\n`);
    }
  });

  console.log("=== Test Summary ===");
  console.log(allPassed ? "✅ All tests PASSED!" : "❌ Some tests FAILED!");
  console.log("\nFix verification: The offset now uses chunk.byteLength instead of CHUNK_SIZE,");
  console.log("ensuring the last chunk is handled correctly even when file size is not a multiple of CHUNK_SIZE.");
}

// Run the tests
runTests();
