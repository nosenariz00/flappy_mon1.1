// wallet.js — Monad Testnet (EVM-like) integration

import { ethers } from "https://cdn.jsdelivr.net/npm/ethers@5.7.2/dist/ethers.esm.min.js";

// ---------- UI Elements ----------
const connectWalletBtn = document.getElementById('connectWalletBtn');
const mintBtn = document.getElementById('mintBtn');
const walletDisplay = document.getElementById('wallet-display');
const controls = document.getElementById('controls');

// ---------- Monad chain params ----------
const MONAD_PARAMS = {
  chainId: '0x279f', // 10143 decimal
  chainName: 'Monad Testnet',
  nativeCurrency: { name: 'MON', symbol: 'MON', decimals: 18 },
  rpcUrls: ['https://testnet-rpc.monad.xyz'],
  blockExplorerUrls: ['https://testnet.monadexplorer.com/'],
};

// ---------- Contract Info ----------
const CONTRACT_ADDRESS = "0x11ddb63052d2ad69d15c7879890104eccccff3be";
const CONTRACT_ABI = [
  "function mint() public",
  "function balanceOf(address owner) view returns (uint256)"
];

// ---------- State ----------
let detected = [];
let selectedKey = null;
let provider = null;
let signer = null;
let contract = null;
let currentAccount = null;
let showWalletSelector = false;

// ---------- EIP-6963 detection ----------
const EIP6963_ANNOUNCE = 'eip6963:announceProvider';
const EIP6963_REQUEST = 'eip6963:requestProvider';

function renderSelector() {
  let walletsDetectedRoot = document.getElementById('walletsDetected');
  if (!walletsDetectedRoot) {
    walletsDetectedRoot = document.createElement('div');
    walletsDetectedRoot.id = 'walletsDetected';
    document.body.appendChild(walletsDetectedRoot);
  }
  walletsDetectedRoot.innerHTML = '';
  if (!showWalletSelector) {
    walletsDetectedRoot.style.display = 'none';
    const oldModal = document.getElementById('walletsModal');
    if (oldModal) oldModal.remove();
    return;
  }
  walletsDetectedRoot.style.display = 'none';

  let modal = document.getElementById('walletsModal');
  if (modal) modal.remove();
  modal = document.createElement('div');
  modal.id = 'walletsModal';
  modal.className = 'wallets-modal';
  modal.style.position = 'fixed';
  modal.style.top = '50%';
  modal.style.left = '50%';
  modal.style.transform = 'translate(-50%, -50%)';
  modal.style.background = '#222';
  modal.style.borderRadius = '16px';
  modal.style.boxShadow = '0 8px 32px rgba(0,0,0,0.25)';
  modal.style.padding = '32px 24px 24px 24px';
  modal.style.zIndex = '9999';
  modal.style.minWidth = '320px';
  modal.style.maxWidth = '90vw';
  modal.style.textAlign = 'center';

  const closeBtn = document.createElement('button');
  closeBtn.className = 'wallets-modal-close';
  closeBtn.innerHTML = '&times;';
  closeBtn.title = 'Close';
  closeBtn.style.position = 'absolute';
  closeBtn.style.top = '12px';
  closeBtn.style.right = '18px';
  closeBtn.style.background = 'transparent';
  closeBtn.style.border = 'none';
  closeBtn.style.fontSize = '2rem';
  closeBtn.style.cursor = 'pointer';
  closeBtn.onclick = () => {
    showWalletSelector = false;
    renderSelector();
    connectWalletBtn.classList.remove('hidden');
  };
  modal.appendChild(closeBtn);

  if (!detected.length) {
    modal.innerHTML += `<p style="margin:32px 0;">No wallets detected.<br>Install MetaMask, Rabby, Phantom, etc.<br>and reload the page.</p>`;
  } else {
    const label = document.createElement('label');
    label.textContent = 'Select your wallet';
    label.style.marginBottom = '18px';
    label.style.display = 'block';
    label.style.fontWeight = 'bold';
    label.style.fontSize = '1.15em';
    modal.appendChild(label);

    const btnGroup = document.createElement('div');
    btnGroup.id = 'walletBtnGroup';
    btnGroup.style.display = 'flex';
    btnGroup.style.flexDirection = 'column';
    btnGroup.style.alignItems = 'center';
    btnGroup.style.width = '100%';
    btnGroup.style.gap = '18px';
    btnGroup.style.margin = '0 auto';

    detected.forEach(({ info }, idx) => {
      const key = `${info.uuid}-${info.name}`;
      let displayName = info.name;
      if (displayName.includes('.')) displayName = displayName.split('.').pop();
      displayName = displayName.charAt(0).toUpperCase() + displayName.slice(1);

      let iconHtml = '';
      if (info.rdns && info.rdns.toLowerCase().includes('phantom')) {
        iconHtml = `<img src="https://raw.githubusercontent.com/solana-labs/phantom-docs/main/static/img/phantom-icon-purple.svg" alt="Phantom" style="width:28px;height:28px;vertical-align:middle;margin-right:12px;border-radius:8px;">`;
        displayName = 'Phantom';
      } else if (info.icon) {
        iconHtml = `<img src="${info.icon}" alt="" style="width:24px;height:24px;vertical-align:middle;margin-right:10px;">`;
      }

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wallet-animated-btn';
      btn.setAttribute('data-key', key);
      btn.style.width = '80%';
      btn.style.maxWidth = '340px';
      btn.style.padding = '14px 0';
      btn.style.fontSize = '1.08em';
      btn.style.borderRadius = '10px';
      btn.style.border = '2px solid #ffcc00';
      btn.style.background = '#181818';
      btn.style.color = '#fff';
      btn.style.boxShadow = '0 2px 8px rgba(0,0,0,0.12)';
      btn.style.cursor = 'pointer';
      btn.style.transition = 'outline 0.2s';
      btn.style.display = 'flex';
      btn.style.alignItems = 'center';
      btn.style.justifyContent = 'center';
      btn.style.gap = '10px';
      if (selectedKey === key) btn.style.outline = '2px solid #ffcc00';
      btn.innerHTML = `${iconHtml}${displayName}${info.rdns && displayName.toLowerCase() !== info.rdns.toLowerCase() ? ' · ' + info.rdns : ''}`;
      btn.onclick = () => {
        selectedKey = key;
        btnGroup.querySelectorAll('button').forEach(b => b.style.outline = '');
        btn.style.outline = '2px solid #ffcc00';
        connectSelectedWallet();
        showWalletSelector = false;
        renderSelector();
      };
      btnGroup.appendChild(btn);
      if (!selectedKey && idx === 0) {
        selectedKey = key;
        btn.style.outline = '2px solid #ffcc00';
      }
    });
    modal.appendChild(btnGroup);
  }

  document.body.appendChild(modal);
}

function listenForProviders(timeoutMs = 800) {
  detected = [];
  renderSelector();

  window.addEventListener(EIP6963_ANNOUNCE, (event) => {
    const { info, provider } = event.detail;
    if (!detected.find((d) => d.info.uuid === info.uuid)) {
      detected.push({ info, provider });
      renderSelector();
    }
  });

  window.dispatchEvent(new Event(EIP6963_REQUEST));

  // Fallback: window.ethereum
  setTimeout(() => {
    if (window.ethereum) {
      if (!detected.find(d => d.provider === window.ethereum)) {
        detected.push({
          info: {
            name: window.ethereum.isMetaMask ? 'MetaMask (legacy)' : 'Injected (legacy)',
            uuid: 'legacy-ethereum',
            rdns: null,
            icon: ''
          },
          provider: window.ethereum
        });
        renderSelector();
      }
    }
    if (!detected.length) {
      renderSelector();
    }
  }, timeoutMs);
}

// ---------- Helpers ----------
function short(addr) {
  return addr ? `${addr.slice(0,6)}…${addr.slice(-4)}` : '';
}

function setStatus(text, connected = false) {
  if (!walletDisplay) return;
  walletDisplay.textContent = text;
  walletDisplay.title = text;
  if (connected) {
    walletDisplay.classList.remove('hidden');
    walletDisplay.style.cursor = 'pointer';
  } else {
    walletDisplay.classList.add('hidden');
    walletDisplay.style.cursor = 'default';
  }
}

// ---------- Connect / Disconnect ----------
async function connectSelectedWallet() {
  try {
    if (!detected.length) {
      alert('No wallets detected. Install MetaMask, Rabby, Phantom, etc.');
      return;
    }
    const choice = selectedKey || `${detected[0].info.uuid}-${detected[0].info.name}`;
    const entry = detected.find(d => `${d.info.uuid}-${d.info.name}` === choice) || detected[0];
    const selectedProvider = entry.provider;

    // Verifica que el provider tenga el método request
    if (!selectedProvider || typeof selectedProvider.request !== 'function') {
      alert('The wallet provider is not valid or does not support Web3. Try MetaMask, Rabby, etc.');
      return;
    }

    // Cambia/red a Monad Testnet si es necesario
    const currentChainId = await selectedProvider.request({ method: 'eth_chainId' });
    if (currentChainId !== MONAD_PARAMS.chainId) {
      try {
        await selectedProvider.request({
          method: 'wallet_switchEthereumChain',
          params: [{ chainId: MONAD_PARAMS.chainId }],
        });
      } catch (switchError) {
        if (switchError.code === 4902) {
          await selectedProvider.request({
            method: 'wallet_addEthereumChain',
            params: [MONAD_PARAMS],
          });
        } else {
          alert("Error switching network: " + switchError.message);
          throw switchError;
        }
      }
    }

    // Solicita cuentas
    const accounts = await selectedProvider.request({ method: 'eth_requestAccounts' });
    currentAccount = accounts[0];
    setStatus(short(currentAccount), true);

    provider = new ethers.providers.Web3Provider(selectedProvider);
    signer = provider.getSigner();
    contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);

    mintBtn.disabled = false;
    controls.classList.remove('hidden');
    connectWalletBtn.classList.add('hidden');
    showStatusMessage("Wallet connected successfully.", "info");

    // Actualiza el estado global de conexión
    window.walletConnected = true;
    window.userAddress = currentAccount;
    // Actualiza el display de wallet
    walletDisplay.classList.remove('hidden');
    walletDisplay.textContent = `Connected: ${short(currentAccount)}`;
    walletDisplay.title = currentAccount;
  } catch (err) {
    console.error(err);
    showStatusMessage("Error connecting wallet: " + err.message, "error");
  }
}

function showStatusMessage(message, type = 'info', link = null) {
  let container = document.querySelector('.status-message-container');
  if (!container) {
    container = document.createElement('div');
    container.className = 'status-message-container';
    document.body.appendChild(container);
  }
  const statusEl = document.createElement('div');
  statusEl.className = `status-message status-${type}`;
  statusEl.innerHTML = message;
  if (link) {
    statusEl.style.cursor = "pointer";
    statusEl.onclick = () => window.open(link, "_blank");
  }
  container.insertBefore(statusEl, container.firstChild);
  setTimeout(() => {
    statusEl?.remove();
    if (container.childElementCount === 0) {
      container.remove();
    }
  }, 3000);
}

function disconnectWallet() {
  currentAccount = null;
  provider = null;
  signer = null;
  contract = null;
  mintBtn.disabled = true;
  controls.classList.add('hidden');
  walletDisplay.classList.add('hidden');
  walletDisplay.textContent = '';
  walletDisplay.removeAttribute('title');
  walletDisplay.removeAttribute('data-tooltip');
  connectWalletBtn.classList.remove('hidden');
  showStatusMessage("Wallet disconnected", "info");
  document.getElementById('gameScreen').classList.add('hidden');
  document.getElementById('lobby').classList.remove('hidden');
  document.body.classList.remove('game-active');
  if (window.p5 && window.p5.instance) {
    try { window.p5.instance.remove(); } catch (e) {}
  }
  const flappyContainer = document.getElementById('flappyContainer');
  if (flappyContainer) {
    const canvases = flappyContainer.getElementsByTagName('canvas');
    while (canvases.length > 0) {
      canvases[0].remove();
    }
  }
}
let walletConnected = false;

window.addEventListener('eip6963:providerSelected', async (event) => {
  const providerFn = event.detail.provider;
  const provider = await providerFn();
  const ethersProvider = new ethers.providers.Web3Provider(provider, 'any');
  signer = ethersProvider.getSigner();

  try {
    const address = await signer.getAddress();
    walletConnected = true;

    // Actualiza el DOM
    document.getElementById('walletStatus').textContent = `Connected: ${address}`;
    document.getElementById('controls')?.classList.remove('hidden');
  } catch (err) {
    console.error('Error al obtener dirección:', err);
  }
});

// ---------- Mint NFT ----------
async function mintNFT() {
  if (!contract) {
    showStatusMessage("Primero conecta tu wallet.", "error");
    return;
  }
  try {
    const tx = await contract.mint();
    await tx.wait();
    const explorerUrl = `https://testnet.monadexplorer.com/tx/${tx.hash}`;
    showStatusMessage(
      `NFT minted.<br><span style="font-size:0.95em;">View in explorer</span>`,
      "info",
      explorerUrl
    );
  } catch (err) {
    console.error(err);
    let explorerUrl = null;
    if (err?.transaction?.hash) {
      explorerUrl = `https://testnet.monadexplorer.com/tx/${err.transaction.hash}`;
    }
    if (err.code === 'ACTION_REJECTED') {
      showStatusMessage(
        `Mint cancelled by user.<br>${explorerUrl ? '<span style="font-size:0.95em;">View in explorer</span>' : ''}`,
        "error",
        explorerUrl
      );
    } else {
      showStatusMessage(
        `Error minting: ${err.message}<br>${explorerUrl ? '<span style="font-size:0.95em;">View in explorer</span>' : ''}`,
        "error",
        explorerUrl
      );
    }
  }
}

// ---------- Bind UI ----------
connectWalletBtn?.addEventListener('click', connectWallet);
mintBtn.addEventListener('click', mintNFT);
walletDisplay.addEventListener('mouseenter', () => {
  walletDisplay.setAttribute('data-tooltip', 'Disconnect wallet');
});
walletDisplay.addEventListener('click', () => {
  disconnectWallet();
});

// Estado inicial
mintBtn.disabled = true;
controls.classList.add('hidden');
walletDisplay.classList.add('hidden');
walletDisplay.textContent = '';
walletDisplay.removeAttribute('title');
walletDisplay.removeAttribute('data-tooltip');
showWalletSelector = false;
setStatus('Not connected', false);
renderSelector();

// Modifica connectWallet para abrir el selector y actualizar el estado global
function connectWallet() {
  listenForProviders();
  showWalletSelector = true;
  renderSelector();
  connectWalletBtn.classList.add('hidden');
}

// Exporta la dirección actual
function getCurrentAccount() {
  return window.userAddress || currentAccount;
}

// Export para otros módulos si lo necesitas
export { contract, disconnectWallet, signer, currentAccount, connectWallet, getCurrentAccount, showStatusMessage };

