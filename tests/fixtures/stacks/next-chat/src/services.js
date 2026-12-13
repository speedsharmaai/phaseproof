import sendgrid from '@sendgrid/mail';

sendgrid.setApiKey(process.env.SENDGRID_API_KEY);

export const history = (room) => fetch(`${process.env.CHAT_API_URL}/rooms/${room}/messages`);

export const gif = (q) => fetch(`https://api.giphy.com/v1/gifs/search?q=${q}&api_key=${process.env.GIPHY_API_KEY}`);

export const notify = (to) => sendgrid.send({ to, from: 'chat@example.com', subject: 'New message' });
