// Mount the widget with options set in code. Everything here is optional.
// `provider` is the wallet your site already connected (any EIP-1193 provider);
// leave it out and the widget offers the visitor's own browser wallet.
BlazePhoenixWidget.mount('#box-3', {
  chain: 'base',
  chains: ['base', 'ethereum', 'optimism', 'arbitrum', 'robinhood'],
  provider: window.ethereum,          // your wallet library's provider goes here
  followProviderChain: true,          // move with the wallet when it changes network

  // Your nodes per network (https:// or wss://). Public nodes are the fallback
  // unless rpcFallback is false.
  rpc: {
    8453: ['https://mainnet.base.org'],
    42161: 'https://arb1.arbitrum.io/rpc',
  },
  rpcFallback: true,

  // Pin contracts for a network. Pins win over the published manifest.
  // Router and Quoter are both required. Here: the 1.0.0 set on Base.
  contracts: {
    8453: {
      router: '0x2a779f9Be49aac57495A8B6467Cc325a8a47Eb9f',
      quoter: '0x4cEF0615614B212895F45Aa1D4833B16666E18d3',
      version: '1.0.0',
    },
  },
  manifest: true,

  tokenIn: 'ETH',
  tokenOut: 'USDC',
  amount: '0.01',
  slippageBps: 50,                    // 0.5 %
  theme: 'dark',
});
