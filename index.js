const express = require('express');
const cors = require('cors');
require('dotenv').config();
const app = express();
const Port = process.env.PORT || 5000;
const { MongoClient, ServerApiVersion, ObjectId } = require('mongodb');
const { initializeApp, cert } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');

const serviceAccount = process.env.FIREBASE_SERVICE_ACCOUNT
  ? JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)
  : require('./firebase-service-account.json');
initializeApp({
  credential: cert(serviceAccount),
});

app.use(cors());
app.use(express.json());

const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASSWORD}@cluster0.41fp6nd.mongodb.net/?appName=Cluster0`;

const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  }
});

// verifies the Firebase ID token sent as "Authorization: Bearer <token>"
// and attaches req.uid so every route below only ever touches that user's own data
const verifyFirebaseToken = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).send({ message: 'Unauthorized: no token provided' });
  }
  const token = authHeader.split(' ')[1];
  try {
    const decoded = await getAuth().verifyIdToken(token);
    req.uid = decoded.uid;
    next();
  } catch (error) {
    return res.status(401).send({ message: 'Unauthorized: invalid token' });
  }
};

async function run() {
  try {
    await client.connect();

    const bookCollection = client.db('urlibros').collection('books');

    // enforce at the database level: a user can never have the same book twice on their shelf
    await bookCollection.createIndex(
      { uid: 1, googleBooksId: 1 },
      { unique: true }
    );

    // GET /api/books - the logged-in user's full shelf
    app.get('/api/books', verifyFirebaseToken, async (req, res) => {
      const result = await bookCollection
        .find({ uid: req.uid })
        .sort({ createdAt: -1 })
        .toArray();
      res.send(result);
    });

    // POST /api/books - add a book to the shelf
    app.post('/api/books', verifyFirebaseToken, async (req, res) => {
      const { googleBooksId, title, author, coverUrl, status } = req.body;
      const newBook = {
        uid: req.uid,
        googleBooksId,
        title,
        author,
        coverUrl,
        status,
        rating: null,
        review: '',
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      try {
        const result = await bookCollection.insertOne(newBook);
        res.status(201).send(result);
      } catch (error) {
        if (error.code === 11000) {
          return res.status(409).send({ message: 'This book is already on your shelf.' });
        }
        console.log(error);
        res.status(500).send({ message: 'Could not add book.' });
      }
    });

    // PATCH /api/books/:id - update status, rating, or review
    app.patch('/api/books/:id', verifyFirebaseToken, async (req, res) => {
      const id = req.params.id;
      const result = await bookCollection.updateOne(
        { _id: new ObjectId(id), uid: req.uid },
        { $set: { ...req.body, updatedAt: new Date() } }
      );
      res.send(result);
    });

    // DELETE /api/books/:id - remove a book from the shelf
    app.delete('/api/books/:id', verifyFirebaseToken, async (req, res) => {
      const id = req.params.id;
      const result = await bookCollection.deleteOne({
        _id: new ObjectId(id),
        uid: req.uid,
      });
      res.send(result);
    });

    await client.db("admin").command({ ping: 1 });
    console.log("Pinged your deployment. You successfully connected to MongoDB!");
  } finally {
    // await client.close();
  }
}
run().catch(console.dir);

app.get('/', (req, res) => {
  res.send('Book is running')
})

app.listen(Port, () => {
  console.log(`Book is waiting at: ${Port}`)
})