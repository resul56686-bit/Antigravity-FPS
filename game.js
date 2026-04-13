/**
 * ANTIGRAVITY ELITE FPS - GAME ENGINE (STAGE 4: PLAYABLE)
 */

// Global State
let scene, camera, renderer, clock;
let lobbyScene, lobbyCamera, lobbyRenderer, lobbyChar, lobbyClock;
let isGameActive = false;
let isLobbyActive = true;
let playerName = "OPERATOR";
let points = 0;
let money = 0;
let diamonds = 0;
let health = 100;
let ammo = 30;
let reserveAmmo = 90;
const MAX_MAG_AMMO = 30;

// Multiplayer State
let peer = null;
let conn = null; // Current connection (if client)
let connections = []; // List of connections (if host)
let myPeerId = null;
let remotePlayers = {}; // { peerId: { mesh, nickname } }
let isHost = false;
const GLOBAL_LOBBY_ID = "antigravity-elite-fps-shared-v1"; // Sabit Ortak Oda ID

// Movement & Physics State
let moveForward = false, moveBackward = false, moveLeft = false, moveRight = false;
let velocity = new THREE.Vector3();
let direction = new THREE.Vector3();
let pitch = 0; // Camera vertical rotation
let yaw = 0;   // Camera horizontal rotation
const collidableObjects = [];
const playerBox = new THREE.Box3();

// Reload & Weapon State
let isReloading = false;
let isAiming = false;
let reloadStartTime = 0;
const RELOAD_TIME = 2000; // 2 seconds

// Camera & ADS Constants
let currentFOV = 75;
const NORMAL_FOV = 75;
const AIM_FOV = 30; // 75 / 2.5 = 30 (2.5x Zoom)
const NORMAL_POS = new THREE.Vector3(0.2, -0.25, -0.4);
const AIM_POS = new THREE.Vector3(0, -0.12, -0.25); // Nişangah yüksekliği -0.12 olarak ayarlandı

// Lobby Interaction State
let isDraggingChar = false;
let previousMouseX = 0;
const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();

let isRegisterMode = false;

// STAGE 4: Lobby Manager
const LobbyManager = {
    init() {
        const hasSavedAccount = this.loadProgress();
        
        if (hasSavedAccount) {
            // Auto login logic: Hide login screen immediately
            document.getElementById('display-player-name').innerText = playerName.toUpperCase();
            document.getElementById('login-screen').classList.add('hidden');
            document.getElementById('lobby-screen').classList.remove('hidden');
        } else {
            // No account: Ensure login screen is visible
            document.getElementById('login-screen').classList.remove('hidden');
        }
        
        document.getElementById('tab-login').onclick = () => this.switchAuthMode(false);
        document.getElementById('tab-register').onclick = () => this.switchAuthMode(true);
        document.getElementById('confirm-login-btn').onclick = this.enterLobby.bind(this);
        document.getElementById('play-btn').onclick = this.startGame.bind(this);
        document.getElementById('logout-btn').onclick = this.logout.bind(this);
        
        // Market & Friend Buttons
        document.getElementById('market-btn').onclick = () => document.getElementById('market-modal').classList.remove('hidden');
        document.getElementById('close-market-btn').onclick = () => document.getElementById('market-modal').classList.add('hidden');
        document.getElementById('friend-btn').onclick = () => alert("Arkadaşlık sistemi yakında aktif olacak!");

        this.initLobby3D();
        
        document.getElementById('player-name-input').onkeydown = (e) => {
            if (e.key === 'Enter') document.getElementById('player-pass-input').focus();
        };
        document.getElementById('player-pass-input').onkeydown = (e) => {
            if (e.key === 'Enter') this.enterLobby();
        };
    },

    switchAuthMode(isRegister) {
        isRegisterMode = isRegister;
        document.getElementById('auth-title').innerText = isRegister ? "KAYIT OL" : "GİRİŞ YAP";
        document.getElementById('auth-desc').innerText = isRegister ? "Yeni bir operasyon profili oluşturarak sistemi başlat." : "Operasyon bölgesine dönmek için kimliğini doğrula.";
        document.getElementById('confirm-login-btn').innerText = isRegister ? "KAYIT OL" : "ONAYLA";
        
        if (isRegister) {
            document.getElementById('tab-register').classList.add('active');
            document.getElementById('tab-login').classList.remove('active');
        } else {
            document.getElementById('tab-login').classList.add('active');
            document.getElementById('tab-register').classList.remove('active');
        }
        document.getElementById('login-error-msg').classList.add('hidden');
    },
    
    logout() {
        localStorage.removeItem('antigravity_fps_last_user');
        playerName = "OYUNCU";
        document.getElementById('player-name-input').value = "";
        document.getElementById('player-pass-input').value = "";
        document.getElementById('login-error-msg').classList.add('hidden');
        
        document.getElementById('lobby-screen').classList.add('hidden');
        document.getElementById('login-screen').classList.remove('hidden');
    },

    saveProgress(pass) {
        if (!playerName) return;
        const lowerName = playerName.toLowerCase();
        
        // Load Database
        const dbRaw = localStorage.getItem('antigravity_fps_usersDB') || "{}";
        const db = JSON.parse(dbRaw);
        
        if (!db[lowerName]) {
            // New user if they somehow bypass
            db[lowerName] = { xp: points, money: money, diamonds: diamonds };
        } else {
            db[lowerName].xp = points;
            db[lowerName].money = money;
            db[lowerName].diamonds = diamonds;
        }

        if (pass) db[lowerName].password = pass; 
        
        localStorage.setItem('antigravity_fps_usersDB', JSON.stringify(db));
        
        // Track the last successfully logged in user (for auto-login bypass)
        localStorage.setItem('antigravity_fps_last_user', playerName);
    },

    loadProgress() {
        const lastUser = localStorage.getItem('antigravity_fps_last_user');
        if (lastUser) {
            const lowerName = lastUser.toLowerCase();
            const dbRaw = localStorage.getItem('antigravity_fps_usersDB') || "{}";
            const db = JSON.parse(dbRaw);

            if (db[lowerName] && db[lowerName].password) {
                // Account found and verified! Load it up
                playerName = lastUser;
                points = db[lowerName].xp || 0;
                money = db[lowerName].money || 0;
                diamonds = db[lowerName].diamonds || 0;
                this.updatePlayerUI();
                return true; 
            }
        }
        return false;
    },

    updatePlayerUI() {
        const xpPerLevel = 1000;
        const currentLevel = Math.floor(points / xpPerLevel) + 1;
        const currentXP = points % xpPerLevel;
        const xpPercentage = (currentXP / xpPerLevel) * 100;

        // Update Level Badge
        const levelElem = document.getElementById('display-level');
        if(levelElem) levelElem.innerText = currentLevel;

        // Update XP Bar
        const fillElem = document.getElementById('xp-bar-fill');
        if(fillElem) fillElem.style.width = `${xpPercentage}%`;

        // Update XP Text
        const textElem = document.getElementById('xp-text-overlay');
        if(textElem) textElem.innerText = `${currentXP} / ${xpPerLevel} XP`;
        
        // Update Economy
        const moneyElem = document.getElementById('display-money');
        if(moneyElem) moneyElem.innerText = money.toLocaleString();
        
        const diamondsElem = document.getElementById('display-diamonds');
        if(diamondsElem) diamondsElem.innerText = diamonds.toLocaleString();
    },

    initLobby3D() {
        const container = document.getElementById('lobby-char-container');
        lobbyScene = new THREE.Scene();
        
        lobbyCamera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 1000);
        lobbyCamera.position.set(0, 1.4, 4.5); // Kamerayı ölçeğe göre geri çektik ve yükselttik

        lobbyRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        lobbyRenderer.setPixelRatio(window.devicePixelRatio);
        lobbyRenderer.setSize(window.innerWidth, window.innerHeight);
        lobbyRenderer.shadowMap.enabled = true;
        lobbyRenderer.shadowMap.type = THREE.PCFSoftShadowMap;
        container.appendChild(lobbyRenderer.domElement);

        lobbyClock = new THREE.Clock();

        const ambient = new THREE.AmbientLight(0xffffff, 0.4);
        lobbyScene.add(ambient);
        const spotLight = new THREE.SpotLight(0xffffff, 2);
        spotLight.position.set(2, 6, 4);
        spotLight.castShadow = true;
        spotLight.shadow.mapSize.width = 1024;
        spotLight.shadow.mapSize.height = 1024;
        lobbyScene.add(spotLight);

        const groundGeo = new THREE.PlaneGeometry(20, 20);
        const groundMat = new THREE.MeshStandardMaterial({ 
            color: 0x050505, roughness: 0.1, metalness: 0.8 
        });
        const ground = new THREE.Mesh(groundGeo, groundMat);
        ground.rotation.x = -Math.PI / 2;
        ground.position.y = -1;
        ground.receiveShadow = true;
        lobbyScene.add(ground);

        this.createLobbyCharacter();
        this.setupLobbyInteractions();
        this.animateLobby();
    },

    // REUSABLE CHARACTER FACTORY (R15 Bacon Hair)
    createPlayerModel(name, isMe = false, showLabel = true) {
        const charMesh = new THREE.Group();
        charMesh.scale.set(1.0, 1.0, 1.0); // Karakteri orijinal boyutuna geri döndürdük
        const skinMat = new THREE.MeshStandardMaterial({ color: 0xf5cd30, roughness: 0.4, metalness: 0.1 });
        const shirtMat = new THREE.MeshStandardMaterial({ color: isMe ? 0x222222 : 0x442222, roughness: 0.8 });
        const pantsMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 });
        const hairMat = new THREE.MeshStandardMaterial({ color: 0x3d2314, roughness: 0.6 });

        const faceCanvas = document.createElement('canvas');
        faceCanvas.width = 128; faceCanvas.height = 128;
        const ctx = faceCanvas.getContext('2d');
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, 128, 128);
        ctx.fillStyle = '#000000';
        ctx.fillRect(30, 40, 15, 20); ctx.fillRect(80, 40, 15, 20);
        ctx.beginPath(); ctx.arc(64, 80, 25, 0, Math.PI, false);
        ctx.lineWidth = 6; ctx.stroke();
        const faceTex = new THREE.CanvasTexture(faceCanvas);
        const faceMat = new THREE.MeshStandardMaterial({ map: faceTex, color: 0xf5cd30, roughness: 0.4, metalness: 0.1 });
        const headMats = [skinMat, skinMat, skinMat, skinMat, faceMat, skinMat];

        const head = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 0.55), headMats);
        head.position.y = 2.4; head.castShadow = true;
        head.name = "head"; // Pitch senkronizasyonu için isim veriyoruz
        charMesh.add(head);

        const hairGroup = new THREE.Group();
        const baseHair = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.15, 0.58), hairMat);
        baseHair.position.y = 0.3; baseHair.castShadow = true;
        hairGroup.add(baseHair);
        const info = [
            { p: [-0.32, 0.1,  0.15], r: [0, 0,  0.2], s: [0.1, 0.45, 0.3] },
            { p: [-0.32, 0.1, -0.15], r: [0, 0,  0.2], s: [0.1, 0.45, 0.3] },
            { p: [ 0.32, 0.1,  0.15], r: [0, 0, -0.2], s: [0.1, 0.45, 0.3] },
            { p: [ 0.32, 0.1, -0.15], r: [0, 0, -0.2], s: [0.1, 0.45, 0.3] },
            { p: [-0.15, 0.1, -0.32], r: [-0.2, 0, 0], s: [0.3, 0.45, 0.1] },
            { p: [  0.15, 0.1, -0.32], r: [-0.2, 0, 0], s: [0.3, 0.45, 0.1] },
            { p: [ -0.15, 0.3, 0.32], r: [0.3, 0, 0], s: [0.3, 0.2, 0.1] },
            { p: [  0.15, 0.3, 0.32], r: [0.3, 0, 0], s: [0.3, 0.2, 0.1] }
        ];
        info.forEach(i => {
            const mesh = new THREE.Mesh(new THREE.BoxGeometry(i.s[0], i.s[1], i.s[2]), hairMat);
            mesh.position.set(...i.p); mesh.rotation.set(...i.r); mesh.castShadow = true;
            hairGroup.add(mesh);
        });
        head.add(hairGroup);

        const uT = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.7, 0.5), shirtMat);
        uT.position.y = 1.75; uT.castShadow = true; charMesh.add(uT);
        const lT = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.45, 0.5), shirtMat);
        lT.position.y = 1.25; lT.castShadow = true; charMesh.add(lT);
        const aG = new THREE.BoxGeometry(0.4, 1.2, 0.4);
        const lA = new THREE.Mesh(aG, shirtMat); lA.position.set(-0.75, 1.5, 0); charMesh.add(lA);
        const rA = new THREE.Mesh(aG, shirtMat); rA.position.set(0.75, 1.5, 0); charMesh.add(rA);
        const lG = new THREE.BoxGeometry(0.45, 1.2, 0.5);
        const lL = new THREE.Mesh(lG, pantsMat); lL.position.set(-0.25, 0.6, 0); charMesh.add(lL);
        const rL = new THREE.Mesh(lG, pantsMat); rL.position.set(0.25, 0.6, 0); charMesh.add(rL);

        if (showLabel) {
            const lCanvas = document.createElement('canvas'); lCanvas.width = 256; lCanvas.height = 64;
            const lCtx = lCanvas.getContext('2d');
            // Siyah kutuyu kaldırdık (clearRect/Gölgesiz)
            lCtx.fillStyle = 'rgba(0,0,0,0)'; lCtx.fillRect(0,0,256,64); 
            lCtx.fillStyle = 'white'; lCtx.font = 'bold 36px Orbitron';
            lCtx.textAlign = 'center'; lCtx.fillText(name.toUpperCase(), 128, 45);
            const lTex = new THREE.CanvasTexture(lCanvas);
            const lbl = new THREE.Mesh(new THREE.PlaneGeometry(2, 0.5), new THREE.MeshBasicMaterial({ map: lTex, transparent: true }));
            lbl.position.y = 3.3; // Biraz daha yukarı taşıdık
            lbl.name = "label"; // Billboard etkisi için isim veriyoruz
            charMesh.add(lbl);
        }

        return charMesh;
    },

    createLobbyCharacter() {
        lobbyChar = this.createPlayerModel(playerName || "SİZ", true, false);
        lobbyChar.position.y = -1.4; // Orijinal boyutta karakterin tam ortalanması için konumu düzenledik
        lobbyScene.add(lobbyChar);
    },

    setupLobbyInteractions() {
        window.addEventListener('mousedown', (e) => {
            if (!isLobbyActive) return;
            mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
            mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;
            raycaster.setFromCamera(mouse, lobbyCamera);
            if (raycaster.intersectObject(lobbyChar, true).length > 0) {
                isDraggingChar = true;
                previousMouseX = e.clientX;
            }
        });
        window.addEventListener('mouseup', () => isDraggingChar = false);
        window.addEventListener('mousemove', (e) => {
            if (isDraggingChar && isLobbyActive) {
                lobbyChar.rotation.y += (e.clientX - previousMouseX) * 0.01;
                previousMouseX = e.clientX;
            }
        });
    },

    animateLobby() {
        if (!isLobbyActive) return;
        requestAnimationFrame(this.animateLobby.bind(this));
        if (!isDraggingChar) lobbyChar.position.y = -1 + Math.sin(Date.now() * 0.002) * 0.05;
        lobbyRenderer.render(lobbyScene, lobbyCamera);
    },

    enterLobby() {
        const name = document.getElementById('player-name-input').value.trim();
        const pass = document.getElementById('player-pass-input').value.trim();
        const errorMsg = document.getElementById('login-error-msg');
        
        errorMsg.classList.add('hidden');
        
        if (!name) { errorMsg.innerText = "İsminizi girin!"; errorMsg.classList.remove('hidden'); return; }
        if (!pass) { errorMsg.innerText = "Şifrenizi girin!"; errorMsg.classList.remove('hidden'); return; }
        
        const lowerName = name.toLowerCase();
        const dbRaw = localStorage.getItem('antigravity_fps_usersDB') || "{}";
        const db = JSON.parse(dbRaw);

        if (isRegisterMode) {
            // KAYIT OLMA MANTIĞI
            if (db[lowerName]) {
                errorMsg.innerText = "Bu isim kullanıldı lütfen başka bir isim kullanın.";
                errorMsg.classList.remove('hidden');
                return;
            }
            // Yeni kullanıcı oluşturuldu
            points = 0;
            money = 0;
            diamonds = 0;
        } else {
            // GİRİŞ YAP MA MANTIĞI
            if (!db[lowerName] || db[lowerName].password !== pass) {
                errorMsg.innerText = "Böyle bir hesap bulunamadı veya şifre yanlış.";
                errorMsg.classList.remove('hidden');
                return;
            }
            // Başarılı giriş
            points = db[lowerName].xp || 0;
            money = db[lowerName].money || 0;
            diamonds = db[lowerName].diamonds || 0;
        }
        
        playerName = name;
        document.getElementById('display-player-name').innerText = name.toUpperCase();
        document.getElementById('login-screen').classList.add('hidden');
        document.getElementById('lobby-screen').classList.remove('hidden');
        
        // Şifreyi kaydet (Otomatik giriş için)
        this.saveProgress(pass);
        this.updatePlayerUI();
    },

    startGame() {
        isLobbyActive = false;
        isGameActive = true;
        document.getElementById('lobby-screen').classList.add('hidden');
        document.getElementById('ui-layer').classList.remove('hidden');
        init3DEngine();
        document.body.requestPointerLock();
        setupPauseMenu();
        
        // Multiplayer Init
        if (!peer) NetworkManager.init();
    }
};

const NetworkManager = {
    init() {
        console.log("Online Sistem Başlatılıyor...");
        
        // Önce "Ana Sunucu" olmayı dene
        peer = new Peer(GLOBAL_LOBBY_ID, {
            debug: 1 // Sadece kritik hataları göster
        });

        peer.on('open', (id) => {
            myPeerId = id;
            isHost = true;
            console.log("Global Lobi Kuruldu! Sunucu Sizsiniz.");
        });

        peer.on('connection', (c) => {
            this.setupConnection(c);
            connections.push(c);
        });

        // EĞER ID DOLUYSA (Yani birisi oda kurmuşsa) HATA ALACAĞIZ
        peer.on('error', (err) => {
            if (err.type === 'unavailable-id') {
                console.log("Lobi dolu, mevcut bir odaya katılım sağlanıyor...");
                this.connectAsClient();
            } else {
                console.error("PeerJS Hatası:", err);
            }
        });
    },

    connectAsClient() {
        isHost = false;
        // Mevcut odaya bağlanmak için kendi Peer'imizi rastgele bir ID ile tekrar açıyoruz
        peer = new Peer(); 
        
        peer.on('open', (id) => {
            myPeerId = id;
            console.log("Bağlantı Kimliği Alındı, Lobiye bağlanılıyor...");
            
            const c = peer.connect(GLOBAL_LOBBY_ID);
            this.setupConnection(c);
            conn = c;
        });

        peer.on('error', (err) => {
            console.error("Katılım Hatası:", err);
        });
    },

    setupConnection(c) {
        c.on('open', () => {
            console.log("Ağ Bağlantısı Başarılı!");
            // İlk veriyi (isim) gönder
            c.send({ type: 'init', name: playerName });
        });

        c.on('data', (data) => {
            this.handleData(c.peer, data);
        });

        c.on('close', () => {
            console.log("Bir oyuncu ayrıldı.");
            this.removePlayer(c.peer);
        });
    },

    handleData(peerId, data) {
        if (data.type === 'init') {
            this.createRemotePlayer(peerId, data.name);
        } else if (data.type === 'sync') {
            const rp = remotePlayers[peerId];
            if (rp) {
                // Karakteri tam kafa hizasına (Y=2.4) göre yere basacak şekilde ayarlıyoruz
                rp.mesh.position.lerp(new THREE.Vector3(data.x, data.y - 2.4, data.z), 0.2);
                rp.mesh.rotation.y = data.yaw;
                
                // Kafa Pitch Senkronizasyonu
                const head = rp.mesh.getObjectByName("head");
                if (head) head.rotation.x = -data.pitch;

                // Animasyonlar (Nişan alma vb.)
                if (data.isAiming) {
                    rp.mesh.scale.set(0.9, 1.1, 0.9); // Ufak görsel tepki
                } else {
                    rp.mesh.scale.set(1, 1, 1);
                }
            } else {
                // Eğer oyuncu henüz yoksa yarat
                this.createRemotePlayer(peerId, data.name || "Düşman");
            }
        } else if (data.type === 'damage') {
            takeDamage(data.amount);
        } else if (data.type === 'die') {
            this.removePlayer(peerId);
        }
    },

    createRemotePlayer(peerId, name) {
        if (remotePlayers[peerId]) return;

        // Gerçekçi R15 Modeli Yarat
        const charMesh = NetworkManager.createPlayerModel(name, false);
        scene.add(charMesh);
        
        remotePlayers[peerId] = { 
            mesh: charMesh, 
            name: name,
            hitbox: charMesh // Raycasting için tüm grubu kullanacağız
        };
    },

    createPlayerModel(name, isMe) {
        return LobbyManager.createPlayerModel(name, isMe);
    },

    removePlayer(peerId) {
        if (remotePlayers[peerId]) {
            scene.remove(remotePlayers[peerId].mesh);
            delete remotePlayers[peerId];
        }
    },

    broadcast(data) {
        if (isHost) {
            connections.forEach(c => {
                if (c.open) c.send(data);
            });
        } else if (conn && conn.open) {
            conn.send(data);
        }
    }
};

function setupPauseMenu() {
    document.addEventListener('pointerlockchange', () => {
        if (document.pointerLockElement) {
            document.getElementById('pause-menu').classList.add('hidden');
        } else if (isGameActive) {
            document.getElementById('pause-menu').classList.remove('hidden');
        }
    });

    document.getElementById('pause-resume-btn').onclick = () => document.body.requestPointerLock();
    document.getElementById('pause-lobby-btn').onclick = () => {
        location.reload(); // Hard reset for clean lobby return
    };
}

// GAME ENGINE
function init3DEngine() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x87ceeb); // Light Blue Sky
    scene.fog = new THREE.Fog(0x87ceeb, 20, 150); // Fog to blend horizon

    camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
    camera.position.set(0, 2.4, 10); // Player Spawn Height (Head Level)

    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true; // Enable shadow maps
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    document.getElementById('game-container').appendChild(renderer.domElement);
    
    clock = new THREE.Clock();
    
    // Lighting
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x444444, 0.6); // Sky/Ground light
    hemiLight.position.set(0, 50, 0);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xffffee, 1.2); // Sun light
    sunLight.position.set(50, 100, 50);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 2048;
    sunLight.shadow.mapSize.height = 2048;
    sunLight.shadow.camera.near = 0.5;
    sunLight.shadow.camera.far = 250;
    sunLight.shadow.camera.left = -100;
    sunLight.shadow.camera.right = 100;
    sunLight.shadow.camera.top = 100;
    sunLight.shadow.camera.bottom = -100;
    scene.add(sunLight);

    // Gelişmiş Zemin Dokusu (Fayans/Panel Çizgileri)
    const floorCanvas = document.createElement('canvas');
    floorCanvas.width = 512; floorCanvas.height = 512;
    const fCtx = floorCanvas.getContext('2d');
    fCtx.fillStyle = '#8a8a8a';
    fCtx.fillRect(0, 0, 512, 512);
    fCtx.strokeStyle = '#666';
    fCtx.lineWidth = 4;
    fCtx.strokeRect(0, 0, 512, 512);
    const floorTex = new THREE.CanvasTexture(floorCanvas);
    floorTex.wrapS = THREE.RepeatWrapping;
    floorTex.wrapT = THREE.RepeatWrapping;
    floorTex.repeat.set(100, 100);

    const floorGeo = new THREE.PlaneGeometry(200, 200);
    const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.9, metalness: 0.1 });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    // Map Builder (Çok Detaylı Taktiksel Düzen)
    buildCombatMap();
    
    // Engellere takılmayacak rastgele bir doğma noktası bul
    spawnPlayer();

    createWeapon();
    setupControls();
    animate();
}

function spawnPlayer() {
    let validSpawn = false;
    let sX = 0, sZ = 0;
    
    // 100 kereye kadar uygun (boş) bir zemin arar
    for(let i=0; i<100; i++) {
        // Harita dış duvarları -50 ile +50 arasında olduğu için güvenli alan -45, +45 arası
        sX = (Math.random() - 0.5) * 90;
        sZ = (Math.random() - 0.5) * 90;
        
        const testPos = new THREE.Vector3(sX, 2.4, sZ);
        playerBox.setFromCenterAndSize(testPos, new THREE.Vector3(1.5, 2.5, 1.5)); // Ufak payla test et
        
        let collision = false;
        for(let obj of collidableObjects) {
            if (playerBox.intersectsBox(new THREE.Box3().setFromObject(obj))) {
                collision = true;
                break;
            }
        }
        
        if (!collision) {
            validSpawn = true;
            break; // Boş alan bulundu!
        }
    }
    
    // Ağırlığı uygula (Eğer oyun hiç boşluk bulamazsa güvenli kenara atar)
    if (validSpawn) {
        camera.position.set(sX, 2.4, sZ);
    } else {
        camera.position.set(0, 2.4, 45); // Garanti doğma
    }
}

function buildCombatMap() {
    // 10 Kat Detaylı Dokular (Canvas Procedural Textures)
    
    // Kasa Dokusu (Turuncu Çelik, X Desenli ve Tehlike Yazılı)
    const crateCan = document.createElement('canvas');
    crateCan.width = 512; crateCan.height = 512;
    const cCtx = crateCan.getContext('2d');
    cCtx.fillStyle = '#cc5500'; cCtx.fillRect(0,0,512,512);
    cCtx.strokeStyle = '#222'; cCtx.lineWidth = 25;
    cCtx.strokeRect(0,0,512,512);
    cCtx.beginPath(); cCtx.moveTo(0,0); cCtx.lineTo(512,512); cCtx.moveTo(512,0); cCtx.lineTo(0,512); cCtx.stroke();
    cCtx.fillStyle = '#111'; cCtx.font = "bold 60px Orbitron, sans-serif";
    cCtx.fillText("DANGER", 130, 80);
    const crateTex = new THREE.CanvasTexture(crateCan);

    // Kirli Beton Dokusu (Duvarlar ve Sığınaklar İçin)
    const wallCan = document.createElement('canvas');
    wallCan.width = 512; wallCan.height = 512;
    const wCtx = wallCan.getContext('2d');
    wCtx.fillStyle = '#555555'; wCtx.fillRect(0,0,512,512);
    wCtx.fillStyle = '#444';
    for(let i=0; i<1000; i++) wCtx.fillRect(Math.random()*512, Math.random()*512, Math.random()*8, Math.random()*8); // Noise
    wCtx.strokeStyle = '#333'; wCtx.lineWidth = 4;
    wCtx.strokeRect(0, 0, 512, 128); wCtx.strokeRect(0, 128, 512, 128);
    wCtx.strokeRect(0, 256, 512, 128); wCtx.strokeRect(0, 384, 512, 128);
    const wallTex = new THREE.CanvasTexture(wallCan);
    wallTex.wrapS = THREE.RepeatWrapping; wallTex.wrapT = THREE.RepeatWrapping;

    const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.8 });
    const crateMat = new THREE.MeshStandardMaterial({ map: crateTex, roughness: 0.7, metalness: 0.2 }); 

    function addBox(w, h, d, x, z, material, rotY = 0) {
        const geom = new THREE.BoxGeometry(w, h, d);
        // Map uv repeating based on size
        if (material === wallMat) {
            geom.setAttribute('uv', new THREE.Float32BufferAttribute(geom.attributes.uv.array.map((uv, i) => (i % 2 === 0 ? uv * (w/4) : uv * (h/4))), 2));
        }
        const mesh = new THREE.Mesh(geom, material);
        mesh.position.set(x, h/2, z);
        mesh.rotation.y = rotY;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        scene.add(mesh);
        
        mesh.updateMatrixWorld();
        collidableObjects.push(mesh);
        return mesh;
    }

    // --- DIŞ DUVARLAR ---
    addBox(120, 10, 2,  0, -60, wallMat); 
    addBox(120, 10, 2,  0,  60, wallMat); 
    addBox(2, 10, 120, -60,  0, wallMat); 
    addBox(2, 10, 120,  60,  0, wallMat); 

    // --- MERKEZİ KALE MİMARİSİ (Çok Katmanlı) ---
    addBox(18, 5, 18, 0, 0, wallMat); // Ana Platform
    addBox(8, 9, 8, 0, 0, wallMat); // Yüksek Gözetleme Kulesi
    // Merkeze çıkan yapay siperler (Merdiven hissi vermesi için)
    addBox(4, 2.5, 4, -11, 0, crateMat);
    addBox(4, 2.5, 4,  11, 0, crateMat);
    addBox(4, 2.5, 4, 0, -11, crateMat);
    addBox(4, 2.5, 4, 0,  11, crateMat);
    
    // --- LABİRENT VE SİPER AĞI (Engel yoğunluğu aşırı arttırıldı) ---
    const posList = [-40, -25, 25, 40];
    posList.forEach(px => {
        posList.forEach(pz => {
            // Her köşeye küçük taktiksel L-siperleri veya kasa yığınları
            addBox(6, 3, 2, px, pz, wallMat);
            addBox(2, 3, 6, px + 2, pz - 2, wallMat);
            // Siper yanlarına detay turuncu kasalar
            addBox(2.5, 2.5, 2.5, px - 3, pz + 3, crateMat, Math.PI/4);
        });
    });

    // --- RASTGELE SAVAŞ ALANI ENGELLERİ (Dağınık Kasalar) ---
    for(let i=0; i<15; i++) {
        const rx = (Math.random() - 0.5) * 100;
        const rz = (Math.random() - 0.5) * 100;
        if (Math.abs(rx) > 15 || Math.abs(rz) > 15) { // Merkeze girmesinler
            addBox(3, 3, 3, rx, rz, crateMat, Math.random() * Math.PI);
        }
    }
}

function createWeapon() {
    const gunGroup = new THREE.Group();

    // MATERYALLER (Yüksek Çözünürlüklü ve Farklı Renk Paletleri)
    const polymerMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.9, metalness: 0.1 }); // Siyah plastik/polimer
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x555555, metalness: 0.8, roughness: 0.3 });   // Çelik mekanizma
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x222233, metalness: 0.7, roughness: 0.5 });  // Koyu Gunmetal
    const neonMat = new THREE.MeshStandardMaterial({ color: 0x00f2ff, emissive: 0x00f2ff, emissiveIntensity: 0.8 }); // Mavi Lazer/Neon
    const lensMat = new THREE.MeshStandardMaterial({ color: 0xff4400, emissive: 0xff2200, emissiveIntensity: 0.5 }); // Kırmızı Dürbün Camı
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xb5a642, metalness: 1.0, roughness: 0.2 });   // Altın/Pirinç Vida-Mermi detayları
    const accentMat = new THREE.MeshStandardMaterial({ color: 0xff3c3c, roughness: 0.6 }); // Kırmızı uç namlu koruyucu

    // YARDIMCI FONKSİYON (Silaha Parça Eklemek İçin)
    function addPart(geom, mat, x, y, z, rotX=0, rotY=0, rotZ=0) {
        const mesh = new THREE.Mesh(geom, mat);
        mesh.position.set(x, y, z);
        mesh.rotation.set(rotX, rotY, rotZ);
        mesh.castShadow = true;
        gunGroup.add(mesh);
        return mesh;
    }

    // --- 1. ANA GÖVDE (Core Receiver) - Çok daha ince ve aerodinamik ---
    addPart(new THREE.BoxGeometry(0.035, 0.1, 0.3), polymerMat, 0, 0, 0);
    
    // --- 2. ÜST MEKANİZMA VE RAY SİSTEMİ (Upper Rail) ---
    addPart(new THREE.BoxGeometry(0.04, 0.02, 0.4), metalMat, 0, 0.06, -0.05);

    // --- 3. NAMLU (Inner Barrel) ---
    addPart(new THREE.CylinderGeometry(0.01, 0.01, 0.8, 16), metalMat, 0, 0.02, -0.4, Math.PI/2, 0, 0);

    // --- 4. NAMLU KORUYUCU (Handguard/Shroud) - Havalandırma delikli hissi için ---
    addPart(new THREE.BoxGeometry(0.045, 0.08, 0.3), darkMetal, 0, 0.02, -0.3);
    
    // --- 5. EL FENERİ / LAZER MODÜLÜ (Laser Sight Yandan) ---
    addPart(new THREE.BoxGeometry(0.02, 0.03, 0.12), polymerMat, 0.03, 0.02, -0.35); // Sağ raya takılı
    addPart(new THREE.CylinderGeometry(0.005, 0.005, 0.01, 8), neonMat, 0.03, 0.02, -0.41, Math.PI/2, 0, 0); // Lazer merceği

    // --- 6. ALEV GİZLEYEN (Muzzle Brake) - Detaylı Uç ---
    addPart(new THREE.CylinderGeometry(0.015, 0.015, 0.08, 16), accentMat, 0, 0.02, -0.82, Math.PI/2, 0, 0);
    addPart(new THREE.CylinderGeometry(0.018, 0.018, 0.02, 16), metalMat, 0, 0.02, -0.84, Math.PI/2, 0, 0); // Uç çember çizgisi

    // --- 7. DİPÇİK (Stock Ana Demir) ---
    addPart(new THREE.BoxGeometry(0.02, 0.02, 0.2), metalMat, 0, -0.02, 0.25);

    // --- 8. OMUZ DESTEĞİ (Shoulder Pad) ---
    addPart(new THREE.BoxGeometry(0.03, 0.12, 0.04), polymerMat, 0, -0.05, 0.35);

    // --- 9. YANAK DAYAMA YERİ (Cheek Rest) ---
    addPart(new THREE.CylinderGeometry(0.015, 0.015, 0.1, 8), darkMetal, 0, 0.0, 0.25, Math.PI/2, 0, 0);

    // --- 10. KABZA (Grip) - Ergonomik Eğimli ---
    addPart(new THREE.BoxGeometry(0.03, 0.14, 0.05), polymerMat, 0, -0.1, 0.1, -Math.PI/8, 0, 0);

    // --- 11. ŞARJÖR (Magazine) - Eğimli, Büyük ve Detaylı ---
    addPart(new THREE.BoxGeometry(0.03, 0.2, 0.08), darkMetal, 0, -0.12, -0.08, Math.PI/16, 0, 0);

    // --- 12. ŞARJÖR SERBEST BIRAKMA TUŞU (Mag Release Button) ---
    addPart(new THREE.BoxGeometry(0.04, 0.015, 0.015), brassMat, 0.005, -0.04, -0.03);

    // --- 13. DÜRBÜN ALTI BAĞLANTISI (Optic Mount) ---
    addPart(new THREE.BoxGeometry(0.03, 0.03, 0.08), darkMetal, 0, 0.08, 0);

    // --- 14. DÜRBÜN CAMI / HOLOGRAFİK NİŞANGAH KASASI VE CAMI (Holographic Sight) ---
    // Siyah çerçeve kaplaması (İçi Boş Kasa Giydirme)
    addPart(new THREE.BoxGeometry(0.005, 0.06, 0.02), polymerMat,  0.02, 0.12, 0); // Sağ direk
    addPart(new THREE.BoxGeometry(0.005, 0.06, 0.02), polymerMat, -0.02, 0.12, 0); // Sol direk
    addPart(new THREE.BoxGeometry(0.045, 0.005, 0.02), polymerMat, 0, 0.15, 0);    // Üst direk
    
    // Şeffaf Dürbün Merceği (İçinden bakılabilir!)
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x111111, transparent: true, opacity: 0.2, roughness: 0.0, metalness: 1.0 });
    const redDotMat = new THREE.MeshStandardMaterial({ color: 0xff0000, emissive: 0xff0000, emissiveIntensity: 2.0 });
    
    // Cam
    addPart(new THREE.PlaneGeometry(0.035, 0.05), glassMat, 0, 0.12, -0.011, 0, Math.PI, 0); 
    // Tam merkezde parlayan ufak lazer noktasI (Red Dot)
    addPart(new THREE.CircleGeometry(0.0015, 8), redDotMat, 0, 0.12, -0.012, 0, Math.PI, 0);
    
    // --- 15. MERMİ FIRLATMA YUVASI VE KURMA KOLU (Ejection Port & Charging Handle) ---
    addPart(new THREE.BoxGeometry(0.01, 0.02, 0.06), brassMat, 0.018, 0.02, 0.05); // Altın mermi pimi/yuvası
    addPart(new THREE.CylinderGeometry(0.005, 0.005, 0.03, 8), metalMat, 0.025, 0.02, 0.05, 0, 0, Math.PI/2); // Yana çıkan pim

    // --- 16. TETİK KORKULUĞU (Trigger Guard) ---
    addPart(new THREE.BoxGeometry(0.005, 0.05, 0.005), polymerMat, 0, -0.06, 0.01, Math.PI/4, 0, 0); // Ön koruma
    addPart(new THREE.BoxGeometry(0.005, 0.005, 0.06), polymerMat, 0, -0.08, 0.04); // Alt koruma

    // Silahı Kameranın tam sağ aşağısına (omuz hizası) oturtuyoruz
    gunGroup.position.set(0.2, -0.25, -0.4); 
    
    // FPS Dalgası/Sallantısı için gruba ufak açı ver
    gunGroup.rotation.y = 0.05;

    camera.add(gunGroup);
    scene.add(camera);
}

function setupControls() {
    document.addEventListener('keydown', (e) => {
        if (!isGameActive) return;
        switch(e.code) {
            case 'KeyW': moveForward = true; break;
            case 'KeyS': moveBackward = true; break;
            case 'KeyA': moveLeft = true; break;
            case 'KeyD': moveRight = true; break;
            case 'KeyR':
                if (!isReloading && ammo < MAX_MAG_AMMO && reserveAmmo > 0) {
                    isReloading = true;
                    reloadStartTime = performance.now();
                }
                break;
        }
    });

    document.addEventListener('keyup', (e) => {
        if (!isGameActive) return;
        switch(e.code) {
            case 'KeyW': moveForward = false; break;
            case 'KeyS': moveBackward = false; break;
            case 'KeyA': moveLeft = false; break;
            case 'KeyD': moveRight = false; break;
        }
    });

    document.addEventListener('mousedown', (e) => {
        if (!document.pointerLockElement) return;
        
        if (e.button === 0 && !isReloading) {
            // Sol Tık: Ateş Et
            fireWeapon();
        } else if (e.button === 2 && !isReloading) {
            // Sağ Tık: Nişan Al (ADS)
            isAiming = true;
        }
    });

    document.addEventListener('mouseup', (e) => {
        if (e.button === 2) {
            // Sağ Tık Bırak: Nişandan Çık
            isAiming = false;
        }
    });

    // Sağ tık tarayıcı menüsünü engelle
    document.addEventListener('contextmenu', e => e.preventDefault());

    document.addEventListener('mousemove', (e) => {
        if (document.pointerLockElement) {
            yaw -= e.movementX * 0.002;
            pitch -= e.movementY * 0.002;
            pitch = Math.max(-Math.PI/2, Math.min(Math.PI/2, pitch));
            camera.rotation.set(pitch, yaw, 0, 'YXZ');
        }
    });
}

function fireWeapon() {
    if (ammo > 0) {
        ammo--;
        updateHUD();

        // Raycasting (Vuruş Algılama)
        const raycaster = new THREE.Raycaster();
        const center = new THREE.Vector2(0, 0); // Ekranın tam ortası
        raycaster.setFromCamera(center, camera);

        // Diğer oyuncuların meshlerini bir listeye topla
        const targetMeshes = [];
        for (let id in remotePlayers) {
            targetMeshes.push(remotePlayers[id].mesh);
        }

        const intersects = raycaster.intersectObjects(targetMeshes, true);
        if (intersects.length > 0) {
            // Birini vurduk!
            let hitObject = intersects[0].object;
            // Mesh'in bağlı olduğu remotePlayer'ı bul
            let hitPeerId = null;
            for (let id in remotePlayers) {
                if (remotePlayers[id].mesh.getObjectById(hitObject.id) || remotePlayers[id].mesh === hitObject) {
                    hitPeerId = id;
                    break;
                }
            }

            if (hitPeerId) {
                console.log("Düşman Vuruldu!", hitPeerId);
                // Vurulan kişiye hasar gönder
                NetworkManager.sendDamage(hitPeerId, 20);
                
                // Hit Marker görseli (geçici kırmızı crosshair parlaması)
                const ch = document.querySelector('.crosshair-container');
                if(ch) {
                    ch.style.filter = 'invert(1) sepia(1) saturate(10000%) hue-rotate(0deg)';
                    setTimeout(() => ch.style.filter = 'none', 100);
                }
            }
        }

        // Görsel Tepki (Geri Tepme)
        camera.children[0].position.z += 0.05;
        setTimeout(() => camera.children[0].position.z -= 0.05, 50);
    } else {
        console.log("Mermi bitti!");
    }
}

// Netcode: Hasar Gönderme
NetworkManager.sendDamage = function(targetId, amount) {
    if (isHost) {
        connections.forEach(c => {
            if (c.peer === targetId) c.send({ type: 'damage', amount: amount });
        });
    } else if (conn && conn.peer === targetId) {
        conn.send({ type: 'damage', amount: amount });
    }
};

function takeDamage(amount) {
    health -= amount;
    if (health < 0) health = 0;
    updateHUD();

    if (health <= 0) {
        processDeath();
    }
}

function processDeath() {
    isGameActive = false;
    document.exitPointerLock();
    document.getElementById('death-screen').classList.remove('hidden');
    NetworkManager.broadcast({ type: 'die', peerId: myPeerId });

    let count = 5;
    const timerEl = document.getElementById('respawn-timer');
    const respawnBtn = document.getElementById('respawn-btn');
    
    const interval = setInterval(() => {
        count--;
        timerEl.innerText = count;
        if (count <= 0) {
            clearInterval(interval);
            respawnBtn.classList.remove('hidden');
        }
    }, 1000);

    respawnBtn.onclick = () => {
        respawnPlayer();
    };
}

function respawnPlayer() {
    health = 100;
    ammo = 30;
    reserveAmmo = 90;
    updateHUD();
    
    // Hareket bayraklarını sıfırla (Donma/Kayma olmasın)
    moveForward = moveBackward = moveLeft = moveRight = false;
    velocity.set(0, 0, 0);
    
    document.getElementById('death-screen').classList.add('hidden');
    document.getElementById('respawn-btn').classList.add('hidden');
    document.getElementById('respawn-timer').innerText = "5";
    
    spawnPlayer(); // Rastgele güvenli yer bul
    isGameActive = true;
    animate(); // Döngüyü tekrar başlat!
    document.body.requestPointerLock();
}

function updateHUD() {
    const healthFill = document.getElementById('health-bar-fill');
    const healthText = document.getElementById('health-text');
    if (healthFill && healthText) {
        healthFill.style.width = `${health}%`;
        healthText.innerText = `${health} / 100`;
    }
    
    document.getElementById('current-ammo').innerText = ammo;
    document.getElementById('reserve-ammo').innerText = reserveAmmo;
}

function animate() {
    if (!isGameActive) return;
    requestAnimationFrame(animate);

    const delta = clock.getDelta();
    
    // Yere Sürtünme
    velocity.x -= velocity.x * 10.0 * delta;
    velocity.z -= velocity.z * 10.0 * delta;

    direction.z = Number(moveForward) - Number(moveBackward);
    direction.x = Number(moveRight) - Number(moveLeft);
    direction.normalize();

    // Hızlandırma
    if (moveForward || moveBackward) velocity.z -= direction.z * 100.0 * delta;
    if (moveLeft || moveRight) velocity.x -= direction.x * 100.0 * delta;

    // KATI CİSİM ÇARPIŞMA İÇİN POZİSYONLARI YEDEKLE
    const oldX = camera.position.x;
    const oldZ = camera.position.z;
    const oldPitch = camera.rotation.x;

    // Uçmayı engellemek için geçici olarak kafayı tam karşıya sabitle
    camera.rotation.x = 0; 
    
    // Vektörel İleri/Sağ hareket (Baktığımız tam yöne yönlendirir, W A S D kusursuz çalışır)
    camera.translateX(-velocity.x * delta);
    camera.translateZ(velocity.z * delta);

    // Yeni hedeflenen pozisyon farklarını al
    const moveX = camera.position.x - oldX;
    const moveZ = camera.position.z - oldZ;

    // Kamerayı çarpışma testleri için eski yerine alıp pitch (kamera yukarı/aşağı) açısını geri veriyoruz
    camera.position.set(oldX, 2.4, oldZ);
    camera.rotation.x = oldPitch;

    // KATI CİSİM ÇARPIŞMA (AABB SLIDING COLLISION)
    const playerSize = new THREE.Vector3(1, 2, 1);

    // 1. X Ekseninde Hareket ve Kontrol
    camera.position.x += moveX;
    playerBox.setFromCenterAndSize(camera.position, playerSize);
    for (let obj of collidableObjects) {
        if (playerBox.intersectsBox(new THREE.Box3().setFromObject(obj))) {
            camera.position.x -= moveX; // Çarpışma varsa kaymayı durdur veya geri al
            velocity.x = 0;
            break;
        }
    }

    // 2. Z Ekseninde Hareket ve Kontrol
    camera.position.z += moveZ;
    playerBox.setFromCenterAndSize(camera.position, playerSize);
    for (let obj of collidableObjects) {
        if (playerBox.intersectsBox(new THREE.Box3().setFromObject(obj))) {
            camera.position.z -= moveZ; // Çarpışma varsa geri al
            velocity.z = 0;
            break;
        }
    }
    
    // Yüksekliği tam kafa hizasına (2.4) kilitle
    camera.position.y = 2.4;

    // --- MULTIPLAYER SYNC (Netcode) ---
    if (peer && (conn || connections.length > 0)) {
        NetworkManager.broadcast({
            type: 'sync',
            x: camera.position.x,
            y: camera.position.y,
            z: camera.position.z,
            yaw: yaw,
            pitch: pitch, // Bakış açısını da gönderiyoruz
            isAiming: isAiming,
            name: playerName
        });
    }

    // --- BILLBOARD İSİM ETİKETLERİ ---
    for (let id in remotePlayers) {
        const rp = remotePlayers[id];
        const label = rp.mesh.getObjectByName("label");
        if (label) {
            // İsim etiketinin her zaman bizim kameramıza bakmasını sağlıyoruz
            label.quaternion.copy(camera.quaternion);
        }
    }

    // --- SİLAH YAKINLAŞTIRMA (NİŞAN ALMA - ADS) LERP ---
        currentFOV += (AIM_FOV - currentFOV) * 15 * delta;
        camera.children[0].position.lerp(AIM_POS, 15 * delta);
        camera.children[0].rotation.y += (0 - camera.children[0].rotation.y) * 15 * delta; // Nişan alırken silahı düzleştir
        
        // CSS nişangahını dürbün içinde de göster
        const ch = document.querySelector('.crosshair-container');
        if(ch) ch.style.opacity = '1.0';
        if(ch) ch.style.transform = 'translate(-50%, -50%) scale(0.6)'; // Dürbün içinde biraz daha küçük görünsün (isteğe bağlı)
    } else if (!isReloading) {
        currentFOV += (NORMAL_FOV - currentFOV) * 15 * delta;
        camera.children[0].position.lerp(NORMAL_POS, 15 * delta);
        camera.children[0].rotation.y += (0.05 - camera.children[0].rotation.y) * 15 * delta; // Bel hizasına dönerken hafif yan duruş
        
        // CSS nişangahını normal boyutuna getir
        const ch = document.querySelector('.crosshair-container');
        if(ch) {
            ch.style.opacity = '0.8';
            ch.style.transform = 'translate(-50%, -50%) scale(1.0)';
        }
    }
    
    // Uygula
    camera.fov = currentFOV;
    camera.updateProjectionMatrix();

    // --- SİLAH ŞARJÖR YENİLEME ANİMASYONU (RELOAD) ---
    if (isReloading) {
        const t = performance.now() - reloadStartTime;
        if (t < RELOAD_TIME) {
            // Silahı aşağı indir ve döndür (Şarjör değiştirme hissi)
            const dip = Math.sin((t / RELOAD_TIME) * Math.PI); // 0 dan 1 e çıkar, sonra geri 0 a iner
            camera.children[0].rotation.x = -dip * 1.2;          // Namlu aşağı bakar
            camera.children[0].position.y = -0.25 - (dip * 0.3); // Silah aşağı iner
            camera.children[0].rotation.z = dip * 0.5;           // Hafif sağa yatar
        } else {
            // RELOAD BİTER
            isReloading = false;
            camera.children[0].rotation.x = 0;
            camera.children[0].rotation.z = 0;
            camera.children[0].position.y = -0.25;

            // Mermi Mantığı
            const needed = MAX_MAG_AMMO - ammo;
            if (reserveAmmo >= needed) {
                ammo = MAX_MAG_AMMO;
                reserveAmmo -= needed;
            } else {
                ammo += reserveAmmo;
                reserveAmmo = 0;
            }
            updateHUD();
        }
    }

    renderer.render(scene, camera);
}

window.onload = () => LobbyManager.init();

window.onresize = () => {
    if (isLobbyActive) {
        lobbyCamera.aspect = window.innerWidth / window.innerHeight;
        lobbyCamera.updateProjectionMatrix();
        lobbyRenderer.setSize(window.innerWidth, window.innerHeight);
    }
    if (camera) {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
    }
};
