/**
 * Stage 0 stub — seed templates land in Stage 3+ (COA / Demo Company).
 * Wire via package.json "prisma.seed" when Stage 3 begins.
 */
export async function main() {
  console.log("No seed data in Stage 0.");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  void main();
}
