require('dotenv').config()
const express = require('express')
const app = express()
const stripe = require('stripe')(process.env.VITE_STRIPE_KEY);
const { MongoClient, ServerApiVersion, ObjectId } = require('mongodb');
const cors = require('cors')
const admin = require("firebase-admin");
const port = process.env.PORT || 3000


// const serviceAccount = require("./scholar-stream-firebase-adminsdk-.json");

const decoded = Buffer.from(process.env.FB_SERVICE_KEY, 'base64').toString('utf8')
const serviceAccount = JSON.parse(decoded);

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount)
});


// middleWare
app.use(express.json())
app.use(cors())

const uri = `mongodb+srv://${process.env.VITE_DB_USER}:${process.env.VITE_DB_PASS}@cluster0.ire4gf9.mongodb.net/?appName=Cluster0`;
const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  }
});

const verifyFBToken = async (req, res, next) => {
    const token = req.headers.authorization

    if (!token) {
        return res.status(401).send({ message: 'Unauthorize access' })
    }
    try {
        const idToken = token.split(' ')[1]
        const decoded = await admin.auth().verifyIdToken(idToken)
        req.decoded_email = decoded.email;
        console.log(decoded)
        next()
    } catch (error) {
        return res.status(401).send({ message: 'unauthorize access' })
    }


}


app.get('/', (req, res) => {
  res.send('ScholarSHip stream is Running now')
})

async function run() {
  try {

    await client.connect();
    const db = client.db('scholar_stream_db')
    const userCollection = db.collection('users')
    const scholarshipCollection = db.collection('scholarships')
    const applicationsCollection = db.collection('applications')
    const reviewsCollection = db.collection('reviews')

    // verify admin ---->
    const verifyAdmin = async (req, res, next) => {
            const email = req.decoded_email;
            const query = { email }
            const user = await userCollection.findOne(query)
            if (!user || user.role !== 'admin') {
                return res.status(403).send({ message: "forbidden access" })
            }
            next()
        }
        // verify moderator--->
    const verifyModerator = async (req, res, next) => {
            const email = req.decoded_email;
            const query = { email }
            const user = await userCollection.findOne(query)
            if (!user || user.role !== 'moderator') {
                return res.status(403).send({ message: "forbidden access" })
            }
            next()
        }

    //  User Apis
    app.post('/users', async (req, res) => {
      const user = req.body;
      user.role = 'student',
        user.createdAt = new Date()
      const email = user.email;
      const userExist = await userCollection.findOne({ email })
      if (userExist) {
        return res.send({ message: 'user already exist' })
      }
      const result = await userCollection.insertOne(user)
      res.send(result)
    })

    app.patch('/users/:id/role',verifyFBToken,verifyAdmin ,async(req,res)=>{
      const {role}=req.body
      const id =req.params.id;
      const query= {_id: new ObjectId(id)}
      const updateRole={
        $set:{role}
      }
      const result=await userCollection.updateOne(query,updateRole)
      res.send(result)
    })

    // to get the role of user.....

    app.get('/users/:email/role', async (req, res) => {
      const email = req.params.email
      const query = { email }
      const user = await userCollection.findOne(query)
      res.send({ role: user.role })
    })

    app.get('/users',verifyFBToken, async(req,res)=>{
      const cursor= userCollection.find()
      const result=await cursor.toArray()
      res.send(result)
    })

    app.delete('/users/:id',verifyFBToken,verifyAdmin, async(req,res)=>{
      const id =req.params.id
      const query ={_id: new ObjectId(id)}
      const result=await userCollection.deleteOne(query)
      res.send(result)
    })

    // scholarship related apis
    app.post('/scholarships', async (req, res) => {
      const body = req.body
      const result = await scholarshipCollection.insertOne(body)
      res.send(result)
    })
    app.get('/scholarships', async (req, res) => {
       const searchText = req.query.searchText
       console.log(searchText)
            const query = {}
            if (searchText) {
                query.$or = [
                    { scholarshipName: { $regex: searchText, $options: 'i' } },
                    { universityName: { $regex: searchText, $options: 'i' } },
                ]
            }
      const cursor = scholarshipCollection.find(query).sort({applicationFees: 1}).limit(6)
      const result = await cursor.toArray()
      res.send(result)
    })
    app.get('/scholarships/top', async (req, res) => {
      const cursor = scholarshipCollection.find().sort({ applicationFees: 1 }).limit(6)
      const result = await cursor.toArray()
      res.send(result)
    })
    app.get('/scholarships/:id', async (req, res) => {
      const id = req.params.id
      const query = { _id: new ObjectId(id) }
      const result = await scholarshipCollection.findOne(query)
      res.send(result)
    })
    app.patch('/scholarships/:id',verifyFBToken,verifyAdmin, async (req, res) => {
      const id = req.params.id;
      const info = req.body;
      const query = { _id: new ObjectId(id) };
      const updateDoc = {
        $set: { ...info }
      };
      const result = await scholarshipCollection.updateOne(query, updateDoc);
      res.send(result);

    });

    app.delete('/scholarships/:id',verifyFBToken,verifyAdmin, async(req,res)=>{
      const id =req.params.id
      const query={_id: new ObjectId(id)}
      const result =await scholarshipCollection.deleteOne(query)
      res.send(result)
    })

    // review related APis,
    app.post('/reviews', async (req, res) => {
      const {userEmail,scholarshipId,scholarshipName,universityName, userName,userImage,rating,comment,createdAt} = req.body
      const exists = await reviewsCollection.findOne({
        userEmail,scholarshipId
      })

      if (exists) {
        return res.status(400).send({ message: 'Review already submitted' })
      }
      const result = await reviewsCollection.insertOne({userEmail,scholarshipId,scholarshipName,universityName, userName,userImage,rating,comment,createdAt})
      res.send(result)
    })

    

    app.delete('/reviews/:id',verifyFBToken, verifyModerator, async(req,res)=>{
      const id=req.params.id
      const query={_id:new ObjectId(id)}
      const result=await reviewsCollection.deleteOne(query)
      res.send(result)
    })

    app.get('/reviews', async (req,res)=>{
      const email=req.query.email;
      const query={}
      if(email){
        query.userEmail=email
      }
      const cursor= reviewsCollection.find(query).sort({ createdAt: -1 })
      const result= await cursor.toArray()
      res.send(result)
    })

    // application 
    app.post('/applications', async (req, res) => {
      const applicationData = req.body
      const scholarshipId = applicationData.scholarshipId

      const existingApplication = await applicationsCollection.findOne({
        scholarshipId,
      });

      if (existingApplication) {
        return res.send({
          message: 'You already have an unpaid application',
          applicationId: existingApplication._id
        });
      }

      const application = {
        ...req.body,
        applicationStatus: 'pending',
        paymentStatus: 'unpaid',
        applicationDate: new Date(),
        feedback: '',
      };

      const result = await applicationsCollection.insertOne(application);
      res.send(result);
    });

    app.get('/applications', async (req, res) => {
      const email = req.query.email
      
      const query = {}
      if (email) {
        query.userEmail = email;

      }

      const cursor = applicationsCollection.find(query).sort({ paidAt: -1 })
      const result = await cursor.toArray()
      res.send(result)
    })

    app.patch('/applications/:id/status',verifyFBToken, verifyModerator, async (req,res)=>{
      const {status}=req.body
      const id=req.params.id
      const query={_id: new ObjectId(id)}
      const statusUpdate={
        $set:{
          applicationStatus:status
        }
      }
      const result=await applicationsCollection.updateOne(query,statusUpdate)
      res.send(result)
    })
    app.patch('/applications/:id/feedback',verifyFBToken, verifyModerator, async (req,res)=>{
      const {feedback}=req.body
      const id=req.params.id
      const query={_id: new ObjectId(id)}
      const statusUpdate={
        $set:{
         feedback:feedback
        }
      }
      const result=await applicationsCollection.updateOne(query,statusUpdate)
      res.send(result)
    })

    

    // payment related apis
    app.post('/payment-checkout-session', async (req, res) => {
      const scholarshipInfo = req.body;
      console.log(scholarshipInfo)

      const totalAmount = parseInt(scholarshipInfo.applicationFees + scholarshipInfo.charge) * 100;
      const session = await stripe.checkout.sessions.create({
        line_items: [
          {
            price_data: {
              currency: 'usd',
              unit_amount: totalAmount,
              product_data: {
                name: `Please Pay For ${scholarshipInfo.universityName} scholarship`
              }
            },
            quantity: 1,
          },
        ],
        mode: 'payment',
        customer_email: scholarshipInfo.studentEmail,
        metadata: {
          applicationId: scholarshipInfo.applicationId,
          scholarshipName: scholarshipInfo.scholarshipName,
          universityName: scholarshipInfo.universityName,

        },

        success_url: `${process.env.SITE_DOMAIN}/dashboard/payment-success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${process.env.SITE_DOMAIN}/dashboard/payment-cancelled?session_id={CHECKOUT_SESSION_ID}`,
      })
      res.send({ url: session.url })
    })

   

    app.patch('/payment-success', async (req, res) => {
      try {
        const sessionId = req.query.session_id;
        if (!sessionId) {
          return res.status(400).send({ message: 'session_id missing' });
        }

        const session = await stripe.checkout.sessions.retrieve(sessionId);
        console.log(session)

        const applicationId = session.metadata.applicationId;
        const transactionId = session.payment_intent;
        const costAmount = session.amount_total / 100;


        if (!applicationId) {
          return res.status(400).send({ message: 'Application ID missing' });
        }

        const application = await applicationsCollection.findOne({
          _id: new ObjectId(applicationId),
        });

        if (!application) {
          return res.status(404).send({ message: 'Application not found' });
        }

        // if (application.paymentStatus === 'paid') {
        //   return res.send({ message: 'Already paid', transactionId });
        // }

        if (session.payment_status === 'paid') {
          await applicationsCollection.updateOne(
            { _id: new ObjectId(applicationId) },
            {
              $set: {
                paymentStatus: 'paid',
                transactionId,
                paidAt: new Date(),
              },
            }
          );

          return res.send({
            success: true,
            message: 'Payment successful',
            scholarshipName: session.metadata.scholarshipName,
            university: session.metadata.universityName,
            costAmount,
            applicationId,

          });
        }

        res.send({ message: 'Payment not completed' });
      } catch (error) {
        console.error(error);
        res.status(500).send({ message: 'Payment verification failed' });
      }
    });


    app.get('/payment-failed', async (req, res) => {
      const sessionId = req.query.session_id;

      const session = await stripe.checkout.sessions.retrieve(sessionId);

      res.send({
        success: false,
        scholarshipName: session.metadata.scholarshipName,

      });
    });


    // await client.db("admin").command({ ping: 1 });
    // console.log("Pinged your deployment. You successfully connected to MongoDB!");
  } finally {

    // await client.close();
  }
}
run().catch(console.dir);



app.listen(port, () => {
  console.log(`Example app listening on port ${port}`)
})
