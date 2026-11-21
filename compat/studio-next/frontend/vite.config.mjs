export default {
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'ethers', test: /node_modules[\\/]ethers[\\/]/ },
            { name: 'wallet-crypto', test: /node_modules[\\/]@noble[\\/]/ },
            { name: 'wallet-encoding', test: /node_modules[\\/]ox[\\/]/ },
          ],
        },
      },
    },
  },
};
