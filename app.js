const express = require('express')
const {open} = require('sqlite')
const app = express()
const sqlite3 = require('sqlite3')
const path = require('path')
const bcrypt = require('bcrypt')
const jwt = require('jsonwebtoken')
app.use(express.json())

const dbPath = path.join(__dirname, 'twitterClone.db')
let db = null

const initialzeTheDatabase = async () => {
  try {
    db = await open({
      filename: dbPath,
      driver: sqlite3.Database,
    })
    app.listen(3000, () => {
      console.log('Server Running at http//localhost:3000/')
    })
  } catch (e) {
    console.log(e.message)
  }
}

initialzeTheDatabase()

///register The new User
app.post('/register/', async (request, response) => {
  const {username, password, name, gender} = request.body
  ///check if username already exist
  const checkusernameExistQuery = `
    SELECT username 
    FROM user
      WHERE username = '${username}';
    `
  const checkUserStatus = await db.get(checkusernameExistQuery)
  console.log(checkUserStatus)
  if (checkUserStatus === undefined) {
    if (password.length < 6) {
      response.status(400)
      response.send('Password is too short')
    } else {
      const hashedPassowrd = await bcrypt.hash(password, 10)
      ///enroll user into database
      const addNewUser = `
          INSERT INTO user(username,name,password,gender)
          VALUES (
              '${username}',
              '${name}',
              '${hashedPassowrd}',
              '${gender}'
          );
      `
      await db.run(addNewUser)
      response.send('User created successfully')
    }
  } else {
    response.status(400)
    response.send('User already exists')
  }
})

// middlewear function
const authorization = (request, response, next) => {
  const authHeader = request.headers['authorization']

  let token

  if (authHeader !== undefined) {
    token = authHeader.split(' ')[1]
  }

  if (token === undefined) {
    response.status(401)
    response.send('Invalid JWT Token')
  } else {
    jwt.verify(token, 'mySecretCode', (error, payload) => {
      if (error) {
        response.status(401)
        response.send('Invalid JWT Token')
      } else {
        request.username = payload.username
        next()
      }
    })
  }
}

///User login Credintial
app.post('/login/', async (request, response) => {
  const {username, password} = request.body
  const checkUserHaveAccorNotQuery = `
  SELECT *
    FROM user 
      WHERE username = '${username}';
  `

  const checkUser = await db.get(checkUserHaveAccorNotQuery)
  console.log(checkUser)

  if (checkUser === undefined) {
    response.status(400)
    response.send('Invalid user')
  } else {
    ///check if paswword is matched

    const comparedPAssword = await bcrypt.compare(password, checkUser.password)
    if (comparedPAssword === true) {
      const payload = {username: username}
      ///creating JWT token
      const token = jwt.sign(payload, 'mySecretCode')
      response.send({jwtToken: token})
    } else {
      response.status(400)
      response.send('Invalid password')
    }
  }
})

///API 3 Returns the latest tweets of people whom the user follows. Return 4 tweets at a time
app.get('/user/tweets/feed/', authorization, async (request, response) => {
  const {username} = request
  console.log(username)

  const getTweetQuerys = `
  SELECT 
    user.username AS username,
    tweet.tweet AS tweet,
    tweet.date_time AS dateTime
  FROM 
    follower INNER JOIN tweet ON follower.following_user_id = tweet.user_id
    INNER JOIN user on user.user_id = tweet.user_id
  WHERE
    follower.follower_user_id = (
      SELECT user_id FROM user WHERE username = '${username}'
    )
  ORDER BY
    tweet.date_time DESC
  LIMIT 4;
  `
  const getDetails = await db.all(getTweetQuerys)
  response.send(getDetails)
})

///API 4
app.get('/user/following/', authorization, async (request, response) => {
  const {username} = request

  const getNamesQuery = `
  SELECT 
     user.name AS name
   FROM 
     follower INNER JOIN user ON user.user_id = follower.following_user_id
   WHERE 
     follower.follower_user_id = (
       SELECT user_id FROM user WHERE username = '${username}'
     )
   ;
  `

  const getnames = await db.all(getNamesQuery)
  response.send(getnames)
})

///API 5
app.get('/user/followers/', authorization, async (request, response) => {
  const {username} = request

  const getFollowersList = `
  SELECT 
    user.name AS name
  FROM 
    follower INNER JOIN user on follower.follower_user_id = user.user_id
  WHERE
    follower.following_user_id = 
    (SELECT user_id FROM user WHERE username = '${username}');

  `
  const getFollowersName = await db.all(getFollowersList)
  response.send(getFollowersName)
})

///API 6
app.get('/tweets/:tweetId/', authorization, async (request, response) => {
  const {tweetId} = request.params
  const {username} = request

  const userIdQuery = `SELECT user_id FROM user WHERE username='${username}';`
  const user = await db.get(userIdQuery)

  const validateQuery = `
    SELECT * FROM follower
    WHERE follower_user_id=${user.user_id}
    AND following_user_id=(SELECT user_id FROM tweet WHERE tweet_id=${tweetId});
  `
  const valid = await db.get(validateQuery)

  if (!valid) {
    response.status(401).send('Invalid Request')
    return
  }

  const tweetQuery = `
    SELECT tweet,
      (SELECT COUNT(*) FROM like WHERE tweet_id=${tweetId}) AS likes,
      (SELECT COUNT(*) FROM reply WHERE tweet_id=${tweetId}) AS replies,
      date_time AS dateTime
    FROM tweet WHERE tweet_id=${tweetId};
  `
  response.send(await db.get(tweetQuery))
})

// API 7
app.get('/tweets/:tweetId/likes/', authorization, async (request, response) => {
  const {username} = request
  const {tweetId} = request.params

  //AccessValidation
  const getUserQuery = `
      SELECT user_id FROM user WHERE username='${username}';
      `

  const dbUser = await db.get(getUserQuery)

  const validateTweetAccessQuery = `
      SELECT * 
      FROM follower 
      WHERE follower_user_id=${dbUser.user_id} 
      AND following_user_id=(SELECT user_id FROM tweet WHERE tweet_id=${tweetId});
      `

  const accessValidationResult = await db.get(validateTweetAccessQuery)

  if (!accessValidationResult) {
    response.status(401)
    response.send('Invalid Request')
    return
  }

  const getDetailsQuery = `
      SELECT user.username AS username 
      FROM user INNER JOIN like ON user.user_id = like.user_id 
      WHERE like.tweet_id = ${tweetId};
    `

  const getDetails = await db.all(getDetailsQuery)
  response.send({likes: getDetails.map(each => each.username)})
})

///API 8
app.get(
  '/tweets/:tweetId/replies/',
  authorization,
  async (request, response) => {
    const {username} = request
    const {tweetId} = request.params

    //AccessValidation
    const getUserQuery = `
      SELECT user_id FROM user WHERE username='${username}';
      `

    const dbUser = await db.get(getUserQuery)

    const validateTweetAccessQuery = `
      SELECT * 
      FROM follower 
      WHERE follower_user_id=${dbUser.user_id} 
      AND following_user_id=(SELECT user_id FROM tweet WHERE tweet_id=${tweetId});
      `

    const accessValidationResult = await db.get(validateTweetAccessQuery)

    if (!accessValidationResult) {
      response.status(401)
      response.send('Invalid Request')
      return
    }

    const getDetailsQuery = `
  SELECT
    user.name AS name,
    reply.reply AS reply
  FROM
    reply
  INNER JOIN user
    ON reply.user_id = user.user_id
  WHERE
    reply.tweet_id = ${tweetId};
`
    const getTweetDetails = await db.all(getDetailsQuery)
    response.send({replies: getTweetDetails})
  },
)

///API 9
app.get('/user/tweets/', authorization, async (request, response) => {
  const {username} = request

  const getDetailsQuery = `
       SELECT
  tweet.tweet AS tweet,
  COUNT(DISTINCT like.like_id) AS likes,
  COUNT(DISTINCT reply.reply_id) AS replies,
  tweet.date_time AS dateTime
FROM tweet
LEFT JOIN like
ON like.tweet_id = tweet.tweet_id
LEFT JOIN reply
ON reply.tweet_id = tweet.tweet_id
WHERE tweet.user_id = (
  SELECT user_id
  FROM user
  WHERE username='${username}'
)
GROUP BY tweet.tweet_id;
      `

  response.send(await db.all(getDetailsQuery))
})

///API 10
app.post('/user/tweets/', authorization, async (request, response) => {
  const {username} = request
  const {tweet} = request.body

  // Get logged-in user's ID
  const getUserQuery = `
    SELECT user_id
    FROM user
    WHERE username='${username}';
  `

  const dbUser = await db.get(getUserQuery)

  // Insert the new tweet
  const createTweetQuery = `
    INSERT INTO tweet (tweet, user_id)
    VALUES ('${tweet}', ${dbUser.user_id});
  `

  await db.run(createTweetQuery)

  response.send('Created a Tweet')
})

///API 11
app.delete('/tweets/:tweetId/', authorization, async (request, response) => {
  const {tweetId} = request.params
  const {username} = request

  // Step 1: Validate access to this Tweet
  const getUserQuery = `
      SELECT user_id FROM user WHERE username='${username}';
      `

  const dbUser = await db.get(getUserQuery)

  const validateTweetAccessQuery = `
     SELECT * 
     FROM tweet 
     WHERE tweet_id=${tweetId} AND user_id=${dbUser.user_id};
   `

  const accessValidationResult = await db.get(validateTweetAccessQuery)

  if (!accessValidationResult) {
    response.status(401)
    response.send('Invalid Request')
    return
  }

  const deleteQuery = `
    DELETE FROM tweet WHERE tweet_id = ${tweetId}; 
  `
  await db.run(deleteQuery)
  response.send('Tweet Removed')
})

module.exports = app
