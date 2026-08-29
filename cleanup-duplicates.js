require('dotenv').config();
const { MongoClient, ServerApiVersion } = require('mongodb');

const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASSWORD}@cluster0.41fp6nd.mongodb.net/?appName=Cluster0`;

const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  }
});

async function cleanup() {
  try {
    await client.connect();
    const bookCollection = client.db('urlibros').collection('books');

    const duplicates = await bookCollection.aggregate([
      {
        $group: {
          _id: { uid: '$uid', googleBooksId: '$googleBooksId' },
          ids: { $push: '$_id' },
          count: { $sum: 1 },
        },
      },
      { $match: { count: { $gt: 1 } } },
    ]).toArray();

    console.log(`Found ${duplicates.length} duplicate book(s).`);

    for (const dup of duplicates) {
      // sort ids, keep the first (oldest), delete the rest
      const idsToDelete = dup.ids.slice(1);
      const result = await bookCollection.deleteMany({ _id: { $in: idsToDelete } });
      console.log(`Removed ${result.deletedCount} duplicate(s) of ${dup._id.googleBooksId} for user ${dup._id.uid}`);
    }

    console.log('Cleanup complete.');
  } finally {
    await client.close();
  }
}

cleanup().catch(console.dir);