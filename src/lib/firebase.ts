import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, OAuthProvider } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

export const googleDriveAuthProvider = new GoogleAuthProvider();
googleDriveAuthProvider.addScope('https://www.googleapis.com/auth/drive.appdata');
googleDriveAuthProvider.setCustomParameters({ prompt: 'consent select_account' });

export const microsoftAuthProvider = new OAuthProvider('microsoft.com');
microsoftAuthProvider.setCustomParameters({ prompt: 'select_account' });
microsoftAuthProvider.addScope('openid');
microsoftAuthProvider.addScope('email');
microsoftAuthProvider.addScope('profile');
