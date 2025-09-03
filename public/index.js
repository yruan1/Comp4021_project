// DOM Elements
const loginTab = document.getElementById('login-tab');
const signupTab = document.getElementById('signup-tab');
const loginForm = document.getElementById('login-form');
const signupForm = document.getElementById('signup-form');
const toSignup = document.getElementById('to-signup');
const toLogin = document.getElementById('to-login');

const loginButton = document.getElementById('login-button');
const signupButton = document.getElementById('signup-button');

const loginError = document.getElementById('login-error');
const signupError = document.getElementById('signup-error');
const signupSuccess = document.getElementById('signup-success');

const loginSpinner = document.getElementById('login-spinner');
const signupSpinner = document.getElementById('signup-spinner');

// Check URL parameters for error messages
window.addEventListener('load', () => {
    const urlParams = new URLSearchParams(window.location.search);
    const error = urlParams.get('error');
    
    if (error === 'session_expired') {
        loginError.textContent = 'Your session has expired or you have logged in from another device.';
        loginError.style.display = 'block';
        // Clear URL parameter
        history.replaceState(null, null, window.location.pathname);
    } else if (error === 'force_logout') {
        loginError.textContent = 'You have been logged out because someone logged in from another device.';
        loginError.style.display = 'block';
        // Clear URL parameter
        history.replaceState(null, null, window.location.pathname);
    }
});

// Tab switching functionality
function switchToLogin() {
    loginTab.classList.add('active');
    signupTab.classList.remove('active');
    loginForm.classList.add('active');
    signupForm.classList.remove('active');
    clearMessages();
}

function switchToSignup() {
    signupTab.classList.add('active');
    loginTab.classList.remove('active');
    signupForm.classList.add('active');
    loginForm.classList.remove('active');
    clearMessages();
}

// Clear all message displays
function clearMessages() {
    loginError.style.display = 'none';
    signupError.style.display = 'none';
    signupSuccess.style.display = 'none';
}

// Event listeners for tab switching
loginTab.addEventListener('click', switchToLogin);
signupTab.addEventListener('click', switchToSignup);
toSignup.addEventListener('click', (e) => {
    e.preventDefault();
    switchToSignup();
});
toLogin.addEventListener('click', (e) => {
    e.preventDefault();
    switchToLogin();
});

// Check if already logged in
fetch('/api/checkauth')
    .then(response => response.json())
    .then(data => {
        if (data.authenticated) {
            // Already logged in, redirect to game
            window.location.href = '/game';
        }
    })
    .catch(error => {
        console.error('Auth check error:', error);
    });

// Validate email format
function isValidEmail(email) {
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailPattern.test(email);
}

// Password validation
function isValidPassword(password) {
    return password.length >= 8 && 
           /[A-Za-z]/.test(password) && 
           /[0-9]/.test(password);
}

// Sign up handler
signupButton.addEventListener('click', async () => {
    const username = document.getElementById('signup-username').value.trim();
    const email = document.getElementById('signup-email').value.trim();
    const password = document.getElementById('signup-password').value;
    const confirmPassword = document.getElementById('signup-confirm').value;
    
    clearMessages();
    
    // Validate inputs
    if (!username || !email || !password || !confirmPassword) {
        signupError.textContent = 'All fields are required';
        signupError.style.display = 'block';
        return;
    }
    
    if (!isValidEmail(email)) {
        signupError.textContent = 'Please enter a valid email address';
        signupError.style.display = 'block';
        return;
    }
    
    if (!isValidPassword(password)) {
        signupError.textContent = 'Password must be at least 8 characters with letters and numbers';
        signupError.style.display = 'block';
        return;
    }
    
    if (password !== confirmPassword) {
        signupError.textContent = 'Passwords do not match';
        signupError.style.display = 'block';
        return;
    }
    
    try {
        // Disable button and show spinner
        signupButton.disabled = true;
        signupSpinner.style.display = 'inline-block';
        
        const response = await fetch('/api/register', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ username, email, password })
        });
        
        const data = await response.json();
        
        if (response.ok) {
            signupSuccess.textContent = 'Account created successfully! You can now log in.';
            signupSuccess.style.display = 'block';
            
            // Clear form
            document.getElementById('signup-username').value = '';
            document.getElementById('signup-email').value = '';
            document.getElementById('signup-password').value = '';
            document.getElementById('signup-confirm').value = '';
            
            // Switch to login after delay
            setTimeout(() => {
                switchToLogin();
            }, 2000);
        } else {
            signupError.textContent = data.message || 'Registration failed';
            signupError.style.display = 'block';
        }
    } catch (error) {
        console.error('Registration error:', error);
        signupError.textContent = 'Server error. Please try again later.';
        signupError.style.display = 'block';
    } finally {
        // Re-enable button and hide spinner
        signupButton.disabled = false;
        signupSpinner.style.display = 'none';
    }
});

// Login handler
loginButton.addEventListener('click', async () => {
    const username = document.getElementById('login-username').value.trim();
    const password = document.getElementById('login-password').value;
    
    clearMessages();
    
    if (!username || !password) {
        loginError.textContent = 'Please enter both username and password';
        loginError.style.display = 'block';
        return;
    }
    
    try {
        // Disable button and show spinner
        loginButton.disabled = true;
        loginSpinner.style.display = 'inline-block';
        
        // Send login request
        const response = await fetch('/api/login', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ username, password })
        });
        
        const data = await response.json();
        
        if (response.ok) {
            // Login successful - redirect to game page
            window.location.href = '/game';
        } else {
            // Login failed
            loginError.textContent = data.message || 'Invalid username or password';
            loginError.style.display = 'block';
            
            // If the user is already logged in elsewhere, provide a force login option
            if (response.status === 403) {
                if (confirm('This account is already logged in elsewhere. Do you want to force login and disconnect other sessions?')) {
                    try {
                        // Force login
                        const forceResponse = await fetch('/api/login', {
                            method: 'POST',
                            headers: {
                                'Content-Type': 'application/json'
                            },
                            body: JSON.stringify({ username, password, force: true })
                        });
                        
                        const forceData = await forceResponse.json();
                        
                        if (forceResponse.ok) {
                            // Force login successful
                            window.location.href = '/game';
                        } else {
                            loginError.textContent = forceData.message || 'Forced login failed';
                            loginError.style.display = 'block';
                        }
                    } catch (forceError) {
                        console.error('Force login error:', forceError);
                        loginError.textContent = 'Server error during forced login';
                        loginError.style.display = 'block';
                    }
                }
            }
        }
    } catch (error) {
        loginError.textContent = 'Server error. Please try again later.';
        loginError.style.display = 'block';
        console.error('Login error:', error);
    } finally {
        // Re-enable button and hide spinner
        loginButton.disabled = false;
        loginSpinner.style.display = 'none';
    }
});

// Add event listeners for Enter key in input fields
document.getElementById('login-username').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
        document.getElementById('login-password').focus();
    }
});

document.getElementById('login-password').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
        loginButton.click();
    }
});

document.getElementById('signup-username').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
        document.getElementById('signup-email').focus();
    }
});

document.getElementById('signup-email').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
        document.getElementById('signup-password').focus();
    }
});

document.getElementById('signup-password').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
        document.getElementById('signup-confirm').focus();
    }
});

document.getElementById('signup-confirm').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
        signupButton.click();
    }
});