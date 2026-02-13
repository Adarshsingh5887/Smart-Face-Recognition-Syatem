## Face Recognition App

A simple web app that:
- Lets users register and log in (stored in localStorage for demo purposes)
- Requests webcam access and performs face detection/recognition in-browser using face-api.js

### Prerequisites
- Node.js 16+ installed

### Setup
```
npm install
npm start
```
Open `http://localhost:3000` in your browser.

### Usage
1. Go to Register to create an account
2. Log in
3. On the main page, allow camera access
4. Add a labeled face (enter a name and capture several samples)
5. Start Recognition to see live recognition boxes and labels

### Notes
- This is a demo; credentials are stored in localStorage (not secure)
- Face data is saved per logged-in user in localStorage
- Models are loaded from a public CDN





