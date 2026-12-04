// Verify the packaged app DB has the expected schema and data
import { PrismaClient } from '@prisma/client'

const db = new PrismaClient()
const docs = await db.document.count()
const credits = await db.creditEntry.count()
const sample = await db.document.findMany({
  take: 5,
  select: { type: true, title: true, updatedAt: true },
  orderBy: { updatedAt: 'desc' },
})
console.log('documents:', docs)
console.log('creditEntries:', credits)
console.log('recent:', JSON.stringify(sample, null, 2))
await db.$disconnect()
