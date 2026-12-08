package com.devsync.common.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationContextInitializer;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.core.Ordered;
import org.springframework.core.io.ClassPathResource;

import javax.crypto.Cipher;
import javax.crypto.KeyAgreement;
import javax.net.ssl.SNIHostName;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLEngine;
import javax.net.ssl.SSLParameters;
import javax.net.ssl.TrustManager;
import javax.net.ssl.TrustManagerFactory;
import javax.net.ssl.X509TrustManager;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.SecureRandom;
import java.security.Signature;
import java.security.cert.CertPath;
import java.security.cert.CertPathValidator;
import java.security.cert.CertificateException;
import java.security.cert.CertificateFactory;
import java.security.cert.PKIXParameters;
import java.security.cert.TrustAnchor;
import java.security.cert.X509Certificate;
import java.security.spec.NamedParameterSpec;
import java.util.Arrays;
import java.util.Collections;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Installs Supabase's Root 2021 CA alongside the JVM default truststore and pre-warms
 * SunJSSE/SunEC TLS primitives before HikariCP or Flyway opens a PostgreSQL socket.
 *
 * <p>On CPU-constrained containers (e.g., 0.1 vCPU), lazy first-time SSLContext, SecureRandom,
 * and X25519/PKIX classloading inside pgjdbc's MakeSSL.convert() can exceed Supavisor's ~2s
 * post-SSLRequest ClientHello window, causing remote handshake termination or broken pipes.
 */
public class PostgresTlsInitializer
        implements ApplicationContextInitializer<ConfigurableApplicationContext>, Ordered {

    private static final Logger log = LoggerFactory.getLogger(PostgresTlsInitializer.class);
    private static final String SUPABASE_CA_RESOURCE = "certs/supabase-prod-ca-2021.crt";
    private static final AtomicBoolean INITIALIZED = new AtomicBoolean(false);

    @Override
    public int getOrder() {
        return Ordered.HIGHEST_PRECEDENCE;
    }

    @Override
    public void initialize(ConfigurableApplicationContext applicationContext) {
        initialize();
    }

    /** Idempotently installs the merged TrustManager and pre-warms TLS 1.3/1.2 primitives. */
    public static void initialize() {
        if (!INITIALIZED.compareAndSet(false, true)) {
            return;
        }
        if ("false".equalsIgnoreCase(System.getProperty("astrocode.tls.prewarm"))) {
            return;
        }

        long startedAt = System.currentTimeMillis();
        try {
            TrustManagerFactory defaultTmf = TrustManagerFactory.getInstance(
                TrustManagerFactory.getDefaultAlgorithm()
            );
            defaultTmf.init((KeyStore) null);
            X509TrustManager systemTm = findX509TrustManager(defaultTmf.getTrustManagers());

            X509Certificate supabaseCa = loadBundledSupabaseCa();
            X509TrustManager activeTm = systemTm;
            X509TrustManager supabaseTm = null;

            if (supabaseCa != null) {
                KeyStore supabaseKs = KeyStore.getInstance(KeyStore.getDefaultType());
                supabaseKs.load(null, null);
                supabaseKs.setCertificateEntry("supabase-root-2021", supabaseCa);

                TrustManagerFactory customTmf = TrustManagerFactory.getInstance(
                    TrustManagerFactory.getDefaultAlgorithm()
                );
                customTmf.init(supabaseKs);
                supabaseTm = findX509TrustManager(customTmf.getTrustManagers());
                activeTm = new CompositeX509TrustManager(systemTm, supabaseTm);
            }

            SSLContext context = SSLContext.getInstance("TLS");
            context.init(null, new TrustManager[] { activeTm }, new SecureRandom());
            SSLContext.setDefault(context);

            warmCryptoAndTlsPrimitives(context, supabaseCa, supabaseTm);
            log.info("Initialized PostgreSQL TLS truststore & pre-warmed JSSE stack in {} ms",
                System.currentTimeMillis() - startedAt);
        } catch (Exception ex) {
            log.warn("Non-fatal TLS pre-warm warning: {}", ex.getMessage());
        }
    }

    static X509TrustManager buildCompositeTrustManagerForTesting(X509TrustManager primary, X509TrustManager secondary) {
        return new CompositeX509TrustManager(primary, secondary);
    }

    private static X509Certificate loadBundledSupabaseCa() {
        ClassPathResource resource = new ClassPathResource(SUPABASE_CA_RESOURCE);
        if (!resource.exists()) {
            log.warn("Bundled Supabase CA resource not found at {}", SUPABASE_CA_RESOURCE);
            return null;
        }
        try (InputStream in = resource.getInputStream()) {
            CertificateFactory cf = CertificateFactory.getInstance("X.509");
            return (X509Certificate) cf.generateCertificate(in);
        } catch (Exception ex) {
            log.warn("Failed to parse bundled Supabase CA certificate: {}", ex.getMessage());
            return null;
        }
    }

    private static void warmCryptoAndTlsPrimitives(
        SSLContext context,
        X509Certificate supabaseCa,
        X509TrustManager supabaseTm
    ) throws Exception {
        if (supabaseCa != null && supabaseTm != null) {
            CertificateFactory cf = CertificateFactory.getInstance("X.509");
            CertPath certPath = cf.generateCertPath(Collections.singletonList(supabaseCa));
            PKIXParameters pkix = new PKIXParameters(Collections.singleton(new TrustAnchor(supabaseCa, null)));
            pkix.setRevocationEnabled(false);
            CertPathValidator.getInstance("PKIX").validate(certPath, pkix);
            supabaseTm.checkServerTrusted(new X509Certificate[] { supabaseCa }, "RSA");
        }

        KeyPairGenerator xdh = KeyPairGenerator.getInstance("XDH");
        xdh.initialize(NamedParameterSpec.X25519);
        KeyPair kp1 = xdh.generateKeyPair();
        KeyPair kp2 = xdh.generateKeyPair();
        KeyAgreement keyAgreement = KeyAgreement.getInstance("XDH");
        keyAgreement.init(kp1.getPrivate());
        keyAgreement.doPhase(kp2.getPublic(), true);
        keyAgreement.generateSecret();

        KeyPairGenerator ec = KeyPairGenerator.getInstance("EC");
        ec.initialize(256);
        ec.generateKeyPair();

        Signature.getInstance("RSASSA-PSS");
        Signature.getInstance("SHA256withRSA");
        Cipher.getInstance("AES/GCM/NoPadding");

        SSLEngine clientEngine = context.createSSLEngine("pooler.supabase.com", 5432);
        clientEngine.setUseClientMode(true);
        SSLParameters params = clientEngine.getSSLParameters();
        params.setEndpointIdentificationAlgorithm("HTTPS");
        params.setServerNames(Collections.singletonList(new SNIHostName("pooler.supabase.com")));
        clientEngine.setSSLParameters(params);
        clientEngine.beginHandshake();
        clientEngine.wrap(
            ByteBuffer.allocate(0),
            ByteBuffer.allocate(clientEngine.getSession().getPacketBufferSize())
        );
        clientEngine.closeOutbound();
    }

    private static X509TrustManager findX509TrustManager(TrustManager[] managers) {
        for (TrustManager manager : managers) {
            if (manager instanceof X509TrustManager x509) {
                return x509;
            }
        }
        throw new IllegalStateException("No X509TrustManager available in TrustManagerFactory");
    }

    private static final class CompositeX509TrustManager implements X509TrustManager {
        private final X509TrustManager primary;
        private final X509TrustManager secondary;
        private final X509Certificate[] acceptedIssuers;

        private CompositeX509TrustManager(X509TrustManager primary, X509TrustManager secondary) {
            this.primary = primary;
            this.secondary = secondary;
            X509Certificate[] p = primary.getAcceptedIssuers();
            X509Certificate[] s = secondary.getAcceptedIssuers();
            this.acceptedIssuers = Arrays.copyOf(p, p.length + s.length);
            System.arraycopy(s, 0, this.acceptedIssuers, p.length, s.length);
        }

        @Override
        public void checkClientTrusted(X509Certificate[] chain, String authType) throws CertificateException {
            primary.checkClientTrusted(chain, authType);
        }

        @Override
        public void checkServerTrusted(X509Certificate[] chain, String authType) throws CertificateException {
            try {
                primary.checkServerTrusted(chain, authType);
            } catch (CertificateException primaryEx) {
                try {
                    secondary.checkServerTrusted(chain, authType);
                } catch (CertificateException secondaryEx) {
                    primaryEx.addSuppressed(secondaryEx);
                    throw primaryEx;
                }
            }
        }

        @Override
        public X509Certificate[] getAcceptedIssuers() {
            return acceptedIssuers.clone();
        }
    }
}
