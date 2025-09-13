import weaviate, { WeaviateClient } from "weaviate-client";

const client: WeaviateClient = await weaviate.connectToWeaviateCloud(
  process.env.WEAVIATE_URL as string,
  {
    authCredentials: new weaviate.ApiKey(process.env.WEAVIATE_API_KEY as string),
  }
);

export default client;
