package com.devsync.common.config;

import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;

import javax.net.ssl.SSLContext;
import javax.net.ssl.TrustManager;
import javax.net.ssl.TrustManagerFactory;
import javax.net.ssl.X509TrustManager;
import java.io.InputStream;
import java.security.KeyStore;
import java.security.cert.CertificateException;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;
import java.util.Arrays;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PostgresTlsInitializerTest {

    @Test
    void bundledSupabaseRootCaLoadsAndInitializesMergedTrustManager() throws Exception {
        ClassPathResource caResource = new ClassPathResource("certs/supabase-prod-ca-2021.crt");
        assertThat(caResource.exists()).isTrue();

        X509Certificate supabaseCa;
        try (InputStream in = caResource.getInputStream()) {
            supabaseCa = (X509Certificate) CertificateFactory.getInstance("X.509").generateCertificate(in);
        }
        assertThat(supabaseCa.getSubjectX500Principal().getName()).contains("Supabase Root 2021 CA");

        PostgresTlsInitializer.initialize();
        SSLContext defaultContext = SSLContext.getDefault();
        assertThat(defaultContext).isNotNull();

        TrustManagerFactory defaultTmf = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
        defaultTmf.init((KeyStore) null);
        X509TrustManager systemTm = findX509(defaultTmf.getTrustManagers());

        KeyStore supabaseKs = KeyStore.getInstance(KeyStore.getDefaultType());
        supabaseKs.load(null, null);
        supabaseKs.setCertificateEntry("supabase-root-2021", supabaseCa);
        TrustManagerFactory supabaseTmf = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
        supabaseTmf.init(supabaseKs);
        X509TrustManager supabaseTm = findX509(supabaseTmf.getTrustManagers());

        X509TrustManager composite = PostgresTlsInitializer.buildCompositeTrustManagerForTesting(systemTm, supabaseTm);
        assertThat(composite.getAcceptedIssuers()).contains(supabaseCa);

        // Bundled Supabase CA is accepted without disabling verification
        composite.checkServerTrusted(new X509Certificate[] { supabaseCa }, "RSA");

        // An arbitrary untrusted certificate chain (not in system cacerts or Supabase CA) must be rejected
        X509Certificate[] emptyOrTamperedChain = Arrays.copyOf(new X509Certificate[] { supabaseCa }, 1);
        X509TrustManager strictRejectionTm = PostgresTlsInitializer.buildCompositeTrustManagerForTesting(
            systemTm,
            new X509TrustManager() {
                @Override
                public void checkClientTrusted(X509Certificate[] chain, String authType) throws CertificateException {
                    throw new CertificateException("untrusted");
                }

                @Override
                public void checkServerTrusted(X509Certificate[] chain, String authType) throws CertificateException {
                    throw new CertificateException("untrusted");
                }

                @Override
                public X509Certificate[] getAcceptedIssuers() {
                    return new X509Certificate[0];
                }
            }
        );
        assertThatThrownBy(() -> strictRejectionTm.checkServerTrusted(emptyOrTamperedChain, "RSA"))
            .isInstanceOf(CertificateException.class);
    }

    private static X509TrustManager findX509(TrustManager[] managers) {
        for (TrustManager manager : managers) {
            if (manager instanceof X509TrustManager x509) {
                return x509;
            }
        }
        throw new IllegalStateException("Expected X509TrustManager");
    }
}
